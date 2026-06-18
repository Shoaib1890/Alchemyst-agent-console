import { ServerMessage, ClientMessage, ConnectionState } from "../types/protocol";

interface AgentProtocolClientOptions {
  url: string;
  onMessage: (message: ServerMessage) => void;
  onConnectionStateChange: (state: ConnectionState, reconnectAttempt?: number) => void;
  onError: (error: Event) => void;
  onLog?: (log: string) => void;
}

export class AgentProtocolClient {
  private url: string;
  private ws: WebSocket | null = null;
  private connectionState: ConnectionState = "DISCONNECTED";

  // Sequencing and reordering state
  private lastProcessedSeq: number = 0;
  private expectedSeq: number = 1;
  private reorderBuffer: Map<number, ServerMessage> = new Map();

  // Reconnection state
  private reconnectAttempt: number = 0;
  private reconnectTimeoutHandle: ReturnType<typeof setTimeout> | null = null;
  private isExplicitClosed: boolean = false;
  private resumeTimerHandle: ReturnType<typeof setTimeout> | null = null;

  // Options callbacks
  private onMessageCallback: (message: ServerMessage) => void;
  private onConnectionStateChangeCallback: (state: ConnectionState, attempt?: number) => void;
  private onErrorCallback: (error: Event) => void;
  private onLogCallback?: (log: string) => void;

  constructor(options: AgentProtocolClientOptions) {
    this.url = options.url;
    this.onMessageCallback = options.onMessage;
    this.onConnectionStateChangeCallback = options.onConnectionStateChange;
    this.onErrorCallback = options.onError;
    this.onLogCallback = options.onLog;
  }

  private log(msg: string) {
    if (this.onLogCallback) {
      this.onLogCallback(msg);
    } else {
      console.log(`[AgentProtocolClient] ${msg}`);
    }
  }

  /**
   * Connect to the WebSocket server
   */
  public connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.isExplicitClosed = false;
    this.updateConnectionState(this.reconnectAttempt > 0 ? "RECONNECTING" : "CONNECTING");
    this.log(`Connecting to ${this.url} (attempt ${this.reconnectAttempt})...`);

    try {
      this.ws = new WebSocket(this.url);
      this.setupSocketHandlers(this.ws);
    } catch (err) {
      this.log(`Connection error: ${String(err)}`);
      this.handleDisconnect();
    }
  }

  /**
   * Disconnect explicitly
   */
  public disconnect() {
    this.isExplicitClosed = true;
    this.clearReconnection();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.updateConnectionState("DISCONNECTED");
    this.log("Disconnected explicitly.");
  }

  /**
   * Send a user message to the agent, resetting sequence numbers
   */
  public sendUserMessage(content: string) {
    this.log(`Sending USER_MESSAGE: "${content}"`);
    
    // Reset sequence tracking for a new conversation turn
    this.lastProcessedSeq = 0;
    this.expectedSeq = 1;
    this.reorderBuffer.clear();
    
    this.sendToServer({
      type: "USER_MESSAGE",
      content,
    });
  }

  /**
   * Send a tool acknowledgment message
   */
  public sendToolAck(callId: string) {
    this.log(`Sending TOOL_ACK for call_id: ${callId}`);
    this.sendToServer({
      type: "TOOL_ACK",
      call_id: callId,
    });
  }

  /**
   * Get current state information
   */
  public getStats() {
    return {
      connectionState: this.connectionState,
      lastProcessedSeq: this.lastProcessedSeq,
      expectedSeq: this.expectedSeq,
      bufferedCount: this.reorderBuffer.size,
      reconnectAttempt: this.reconnectAttempt,
    };
  }

  /**
   * Reset client state completely (used on clean starts)
   */
  public resetSequence() {
    this.lastProcessedSeq = 0;
    this.expectedSeq = 1;
    this.reorderBuffer.clear();
  }

  // ── WebSocket Handler Setup ───────────────────────────────

  private setupSocketHandlers(ws: WebSocket) {
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.log("WebSocket connection established.");
      
      const wasReconnecting = this.connectionState === "RECONNECTING" || this.reconnectAttempt > 0;
      this.reconnectAttempt = 0;

      if (wasReconnecting) {
        // We reconnected! Send RESUME immediately as first message
        this.updateConnectionState("RESUMING");
        this.log(`Resuming connection from last_seq = ${this.lastProcessedSeq}`);
        this.sendToServer({
          type: "RESUME",
          last_seq: this.lastProcessedSeq,
        });
        
        // Start a timeout to transition out of resuming if no messages arrive
        this.startResumeTimeout();
      } else {
        this.updateConnectionState("CONNECTED");
      }
    };

    ws.onmessage = (event) => {
      if (this.ws !== ws) return;
      
      let message: ServerMessage;
      try {
        message = JSON.parse(event.data) as ServerMessage;
      } catch {
        this.log(`Failed to parse incoming message: ${event.data}`);
        return;
      }

      this.processIncomingMessage(message);
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.log("WebSocket connection closed.");
      this.ws = null;
      this.handleDisconnect();
    };

    ws.onerror = (err) => {
      if (this.ws !== ws) return;
      this.log(`WebSocket error: ${JSON.stringify(err)}`);
      this.onErrorCallback(err);
    };
  }

  // ── Sequencing and Reordering Logic ─────────────────────────

  private processIncomingMessage(message: ServerMessage) {
    const seq = message.seq;

    // 1. Deduplication: Discard if already processed
    if (seq <= this.lastProcessedSeq) {
      this.log(`Deduplication: Discarding message seq=${seq} (lastProcessedSeq=${this.lastProcessedSeq}, type=${message.type})`);
      return;
    }

    // 2. Out-of-order buffering
    if (seq > this.expectedSeq) {
      this.log(`Out-of-order message: Buffered seq=${seq} (expectedSeq=${this.expectedSeq}, type=${message.type})`);
      this.reorderBuffer.set(seq, message);
      return;
    }

    // 3. Process in-order message (seq === expectedSeq)
    this.executeMessage(message);
    
    // 4. Process any now-valid buffered messages
    while (this.reorderBuffer.has(this.expectedSeq)) {
      const nextMessage = this.reorderBuffer.get(this.expectedSeq)!;
      this.reorderBuffer.delete(this.expectedSeq);
      this.log(`Flushing buffered message: seq=${nextMessage.seq} (type=${nextMessage.type})`);
      this.executeMessage(nextMessage);
    }
  }

  private executeMessage(message: ServerMessage) {
    this.log(`Processing message: seq=${message.seq}, type=${message.type}`);
    
    // Update tracking
    this.lastProcessedSeq = message.seq;
    this.expectedSeq = message.seq + 1;

    // Handle heartbeats (PING) immediately in-protocol
    if (message.type === "PING") {
      this.sendPong(message.challenge);
    }

    // Trigger user callback
    this.onMessageCallback(message);

    // If we are in RESUMING state, reset the idle timer
    if (this.connectionState === "RESUMING") {
      this.startResumeTimeout();
    }
  }

  private sendPong(challenge: string) {
    this.log(`Responding to PING with challenge: "${challenge}"`);
    this.sendToServer({
      type: "PONG",
      echo: challenge,
    });
  }

  // ── Reconnection Logic ────────────────────────────────────

  private handleDisconnect() {
    if (this.isExplicitClosed) {
      return;
    }

    this.updateConnectionState("RECONNECTING");
    this.clearResumeTimeout();

    // Exponential backoff: 500ms, 1s, 2s, 4s, capped at 10s
    const delay = Math.min(500 * Math.pow(2, this.reconnectAttempt), 10000);
    this.log(`Lost connection. Retrying in ${delay}ms...`);
    
    this.reconnectAttempt++;
    
    if (this.reconnectTimeoutHandle) {
      clearTimeout(this.reconnectTimeoutHandle);
    }

    this.reconnectTimeoutHandle = setTimeout(() => {
      this.connect();
    }, delay);
  }

  private clearReconnection() {
    if (this.reconnectTimeoutHandle) {
      clearTimeout(this.reconnectTimeoutHandle);
      this.reconnectTimeoutHandle = null;
    }
  }

  private startResumeTimeout() {
    this.clearResumeTimeout();
    // If no new messages arrive within 150ms of a replayed event, assume replay is done
    this.resumeTimerHandle = setTimeout(() => {
      this.log("Resume replay completed (idle timeout).");
      this.updateConnectionState("CONNECTED");
    }, 150);
  }

  private clearResumeTimeout() {
    if (this.resumeTimerHandle) {
      clearTimeout(this.resumeTimerHandle);
      this.resumeTimerHandle = null;
    }
  }

  // ── Network Helpers ────────────────────────────────────────

  private sendToServer(message: ClientMessage) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    } else {
      this.log(`Warning: Failed to send message, socket not OPEN. Type: ${message.type}`);
    }
  }

  private updateConnectionState(state: ConnectionState) {
    if (this.connectionState !== state) {
      this.connectionState = state;
      this.onConnectionStateChangeCallback(state, this.reconnectAttempt);
    }
  }
}
