import { describe, it, expect, vi, beforeEach } from "vitest";
import { AgentProtocolClient } from "../AgentProtocolClient";
import { ServerMessage } from "../../types/protocol";

// Simple WebSocket mock
class MockWebSocket {
  public readyState = 1; // OPEN
  public send = vi.fn();
  public close = vi.fn();
  public onopen: (() => void) | null = null;
  public onmessage: ((event: { data: string }) => void) | null = null;
  public onclose: (() => void) | null = null;
  public onerror: ((err: Event) => void) | null = null;
}

describe("AgentProtocolClient Sequencing and Buffering", () => {
  let client: AgentProtocolClient;
  let receivedMessages: ServerMessage[];
  let connectionStates: string[];
  let mockWs: MockWebSocket;

  beforeEach(() => {
    receivedMessages = [];
    connectionStates = [];
    mockWs = new MockWebSocket();

    // Assign mock WebSocket globally
    const mockConstructor = (function() {
      return mockWs;
    } as unknown) as typeof WebSocket & {
      OPEN: number;
      CONNECTING: number;
      CLOSING: number;
      CLOSED: number;
    };
    mockConstructor.OPEN = 1;
    mockConstructor.CONNECTING = 0;
    mockConstructor.CLOSING = 2;
    mockConstructor.CLOSED = 3;
    global.WebSocket = mockConstructor;

    client = new AgentProtocolClient({
      url: "ws://localhost:4747/ws",
      onMessage: (msg) => {
        receivedMessages.push(msg);
      },
      onConnectionStateChange: (state) => {
        connectionStates.push(state);
      },
      onError: () => {},
    });

    // Establish connection mock
    client.connect();
    if (mockWs.onopen) mockWs.onopen();
  });

  it("should process in-order messages immediately", () => {
    const msg1: ServerMessage = { type: "TOKEN", seq: 1, text: "Hello", stream_id: "s1" };
    const msg2: ServerMessage = { type: "TOKEN", seq: 2, text: " world", stream_id: "s1" };

    mockWs.onmessage!({ data: JSON.stringify(msg1) });
    mockWs.onmessage!({ data: JSON.stringify(msg2) });

    expect(receivedMessages).toEqual([msg1, msg2]);
    expect(client.getStats().lastProcessedSeq).toBe(2);
    expect(client.getStats().expectedSeq).toBe(3);
    expect(client.getStats().bufferedCount).toBe(0);
  });

  it("should deduplicate already processed messages", () => {
    const msg1: ServerMessage = { type: "TOKEN", seq: 1, text: "Hello", stream_id: "s1" };

    mockWs.onmessage!({ data: JSON.stringify(msg1) });
    mockWs.onmessage!({ data: JSON.stringify(msg1) }); // duplicate

    expect(receivedMessages).toEqual([msg1]);
    expect(client.getStats().lastProcessedSeq).toBe(1);
    expect(client.getStats().bufferedCount).toBe(0);
  });

  it("should buffer out-of-order messages and process them once the gap is filled", () => {
    const msg1: ServerMessage = { type: "TOKEN", seq: 1, text: "A", stream_id: "s1" };
    const msg2: ServerMessage = { type: "TOKEN", seq: 2, text: "B", stream_id: "s1" };
    const msg3: ServerMessage = { type: "TOKEN", seq: 3, text: "C", stream_id: "s1" };
    const msg4: ServerMessage = { type: "TOKEN", seq: 4, text: "D", stream_id: "s1" };

    // Arrives: 3 (buffered), 4 (buffered), 1 (processed immediately), 2 (processed, triggers 3 and 4)
    mockWs.onmessage!({ data: JSON.stringify(msg3) });
    expect(client.getStats().bufferedCount).toBe(1);
    expect(receivedMessages).toEqual([]);

    mockWs.onmessage!({ data: JSON.stringify(msg4) });
    expect(client.getStats().bufferedCount).toBe(2);
    expect(receivedMessages).toEqual([]);

    mockWs.onmessage!({ data: JSON.stringify(msg1) });
    expect(client.getStats().bufferedCount).toBe(2);
    expect(receivedMessages).toEqual([msg1]);

    mockWs.onmessage!({ data: JSON.stringify(msg2) });
    expect(client.getStats().bufferedCount).toBe(0);
    expect(receivedMessages).toEqual([msg1, msg2, msg3, msg4]);
    expect(client.getStats().lastProcessedSeq).toBe(4);
  });

  it("should answer PING with PONG immediately in-order", () => {
    const ping: ServerMessage = { type: "PING", seq: 1, challenge: "chal123" };
    
    mockWs.onmessage!({ data: JSON.stringify(ping) });

    expect(receivedMessages).toEqual([ping]);
    expect(mockWs.send).toHaveBeenCalledWith(
      JSON.stringify({ type: "PONG", echo: "chal123" })
    );
  });

  it("should respond to a corrupt empty PING correctly", () => {
    const ping: ServerMessage = { type: "PING", seq: 1, challenge: "" };

    mockWs.onmessage!({ data: JSON.stringify(ping) });

    expect(receivedMessages).toEqual([ping]);
    expect(mockWs.send).toHaveBeenCalledWith(
      JSON.stringify({ type: "PONG", echo: "" })
    );
  });
});
