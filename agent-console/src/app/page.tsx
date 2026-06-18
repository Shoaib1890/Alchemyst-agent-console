"use client";

import React, { useState, useEffect, useRef } from "react";
import { AgentProtocolClient } from "../lib/AgentProtocolClient";
import { ChatMessage, TimelineEvent, ConnectionState, ServerMessage, ChatBlock, GroupedEvent, GroupedTokenEvent, SingleTimelineEvent } from "../types/protocol";
import ChatPanel from "../components/ChatPanel";
import TraceTimeline from "../components/TraceTimeline";
import ContextInspector from "../components/ContextInspector";
import { Shield, RefreshCw } from "lucide-react";

export default function Home() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [groupedEvents, setGroupedEvents] = useState<GroupedEvent[]>([]);
  const [contextHistory, setContextHistory] = useState<Record<string, Array<Record<string, unknown>>>>({});
  const [activeContextId, setActiveContextId] = useState<string | null>(null);

  const [connectionState, setConnectionState] = useState<ConnectionState>("DISCONNECTED");
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const [highlightedElementId, setHighlightedElementId] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState("");

  const clientRef = useRef<AgentProtocolClient | null>(null);

  // Helper to incrementally append a timeline event
  function appendTimelineEvent(event: TimelineEvent) {
    setGroupedEvents((prev) => {
      if (event.type === "TOKEN") {
        const streamId = event.stream_id || "default";
        const last = prev[prev.length - 1];
        if (last && last.type === "grouped_tokens" && last.stream_id === streamId) {
          const updatedLast: GroupedTokenEvent = {
            ...last,
            events: [...last.events, event],
            tokenCount: last.tokenCount + 1,
            text: last.text + ((event.detail.text as string) || ""),
            durationMs: event.timestamp - last.timestamp,
            seqRange: [last.seqRange[0], event.seq],
          };
          return [...prev.slice(0, -1), updatedLast];
        } else {
          const newGroup: GroupedTokenEvent = {
            type: "grouped_tokens",
            stream_id: streamId,
            events: [event],
            tokenCount: 1,
            text: (event.detail.text as string) || "",
            durationMs: 0,
            seqRange: [event.seq, event.seq],
            timestamp: event.timestamp,
          };
          return [...prev, newGroup];
        }
      } else {
        const newSingle: SingleTimelineEvent = {
          type: "single",
          event,
          timestamp: event.timestamp,
        };
        return [...prev, newSingle];
      }
    });
  };

  // Handle incoming server messages
  function handleServerMessage(message: ServerMessage) {
    const timestamp = Date.now();

    // 1. Log to trace timeline
    let summary = "";
    const detail: Record<string, unknown> = { ...message } as unknown as Record<string, unknown>;

    switch (message.type) {
      case "TOKEN":
        summary = `Received token chunk: "${message.text}"`;
        break;
      case "TOOL_CALL":
        summary = `Agent requesting tool execution: ${message.tool_name}`;
        break;
      case "TOOL_RESULT":
        summary = `Tool ${message.call_id} returned result`;
        break;
      case "CONTEXT_SNAPSHOT":
        summary = `Pushed context snapshot for ${message.context_id}`;
        break;
      case "PING":
        summary = `Received heartbeat PING challenge="${message.challenge || ""}"`;
        break;
      case "STREAM_END":
        summary = `Stream ${message.stream_id} finished`;
        break;
      case "ERROR":
        summary = `⚠️ Server Error: ${message.message} (code: ${message.code})`;
        break;
    }

    const timelineEvent: TimelineEvent = {
      seq: message.seq,
      timestamp,
      type: message.type,
      summary,
      detail,
      stream_id: "stream_id" in message ? message.stream_id : undefined,
      call_id: "call_id" in message ? message.call_id : undefined,
    };

    appendTimelineEvent(timelineEvent);

    // If this is a PING, we respond with PONG, so let's log PONG in the timeline too!
    if (message.type === "PING") {
      appendTimelineEvent({
        seq: message.seq, // same sequence as parent challenge
        timestamp: timestamp + 2,
        type: "PONG", // render as PONG or custom
        summary: `Replied with PONG echo="${message.challenge || ""}"`,
        detail: { challenge: message.challenge || "" },
      });
    }

    // 2. Update Chat/Inspector state based on message type
    switch (message.type) {
      case "CONTEXT_SNAPSHOT":
        setContextHistory((prev) => {
          const currentList = prev[message.context_id] || [];
          return {
            ...prev,
            [message.context_id]: [...currentList, message.data],
          };
        });
        setActiveContextId(message.context_id);
        break;

      case "TOKEN":
        setMessages((prev) => {
          const existingMsgIdx = prev.findIndex((m) => m.id === message.stream_id);

          if (existingMsgIdx === -1) {
            // New message
            return [
              ...prev,
              {
                id: message.stream_id,
                sender: "agent",
                content: message.text,
                blocks: [{ type: "text", text: message.text, seq: message.seq }],
                timestamp,
              },
            ];
          }

          // Append to existing
          const updated = [...prev];
          const msg = { ...updated[existingMsgIdx] };
          const blocks = [...msg.blocks];
          const lastBlock = blocks[blocks.length - 1];

          if (lastBlock && lastBlock.type === "text") {
            blocks[blocks.length - 1] = {
              type: "text",
              text: lastBlock.text + message.text,
              seq: lastBlock.seq ?? message.seq,
            };
          } else {
            blocks.push({
              type: "text",
              text: message.text,
              seq: message.seq,
            });
          }

          msg.blocks = blocks;
          msg.content = msg.content + message.text;
          updated[existingMsgIdx] = msg;
          return updated;
        });
        break;

      case "TOOL_CALL":
        // Auto-ack immediately inside protocol callback
        clientRef.current?.sendToolAck(message.call_id);

        setMessages((prev) => {
          const existingMsgIdx = prev.findIndex((m) => m.id === message.stream_id);
          const toolBlock: ChatBlock = {
            type: "tool",
            call_id: message.call_id,
            tool_name: message.tool_name,
            args: message.args,
            status: "pending",
            tool_call_seq: message.seq,
          };

          if (existingMsgIdx === -1) {
            // In case a tool call happens before any token (e.g. lookup script)
            return [
              ...prev,
              {
                id: message.stream_id,
                sender: "agent",
                content: "",
                blocks: [toolBlock],
                timestamp,
              },
            ];
          }

          const updated = [...prev];
          const msg = { ...updated[existingMsgIdx] };
          msg.blocks = [...msg.blocks, toolBlock];
          updated[existingMsgIdx] = msg;
          return updated;
        });
        break;

      case "TOOL_RESULT":
        setMessages((prev) => {
          const existingMsgIdx = prev.findIndex((m) => m.id === message.stream_id);
          if (existingMsgIdx === -1) return prev;

          const updated = [...prev];
          const msg = { ...updated[existingMsgIdx] };
          msg.blocks = msg.blocks.map((block) => {
            if (block.type === "tool" && block.call_id === message.call_id) {
              return {
                ...block,
                status: "completed",
                tool_result_seq: message.seq,
                result: {
                  ...message.result,
                  // Tag with result seq so clicking this card can jump to timeline event #seq
                  _seq: message.seq,
                },
              };
            }
            return block;
          });

          updated[existingMsgIdx] = msg;
          return updated;
        });
        break;

      case "ERROR":
        // Append error card into chat
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${timestamp}`,
            sender: "agent",
            content: `Error: ${message.message}`,
            blocks: [
              {
                type: "text",
                text: `⚠️ SERVER ERROR (${message.code}): ${message.message}`,
              },
            ],
            timestamp,
          },
        ]);
        break;
    }
  }

  const appendTimelineEventRef = useRef(appendTimelineEvent);
  const handleServerMessageRef = useRef(handleServerMessage);

  useEffect(() => {
    appendTimelineEventRef.current = appendTimelineEvent;
    handleServerMessageRef.current = handleServerMessage;
  });

  // Initialize Protocol Client on mount
  useEffect(() => {
    // Port 4747 matches our mock agent-server port
    const client = new AgentProtocolClient({
      url: "ws://localhost:4747/ws",
      onConnectionStateChange: (state, attempt = 0) => {
        setConnectionState(state);
        setReconnectAttempt(attempt);
        
        // Add timeline event for connection state changes
        const timestamp = Date.now();
        appendTimelineEventRef.current({
          seq: -1, // Internal system event seq
          timestamp,
          type: "RESUME", // reuse RESUME type or internal categorization
          summary: `Connection state transitioned to: ${state} (Attempt: ${attempt})`,
          detail: { state, attempt },
        });
      },
      onMessage: (message) => {
        handleServerMessageRef.current(message);
      },
      onError: (err) => {
        console.error("Agent Console Error:", err);
      },
      onLog: (log) => {
        console.log(`[Protocol Log] ${log}`);
      },
    });

    clientRef.current = client;
    client.connect();

    return () => {
      client.disconnect();
    };
  }, []);;

  // Submit User Message
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim() || !clientRef.current) return;

    const content = inputValue.trim();
    setInputValue("");

    // Reset UI states for a new turn
    setMessages([]);
    setGroupedEvents([]);
    setContextHistory({});
    setActiveContextId(null);

    // Append user message immediately
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: "user",
      content,
      blocks: [{ type: "text", text: content }],
      timestamp: Date.now(),
    };
    setMessages([userMsg]);

    // Send via protocol
    clientRef.current.sendUserMessage(content);
  };

  // Clear timeline and logs
  const handleResetSession = async () => {
    try {
      await fetch("http://localhost:4747/reset");
      clientRef.current?.resetSequence();
      setMessages([]);
      setGroupedEvents([]);
      setContextHistory({});
      setActiveContextId(null);
    } catch (err) {
      console.error("Failed to reset session:", err);
    }
  };

  return (
    <div className="flex-1 bg-[#090a0f] flex flex-col font-sans select-none overflow-hidden h-screen">
      {/* Global Status Bar Header */}
      <header className="bg-[#0f1118] border-b border-[#1f222e] px-6 py-4 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center space-x-3">
          <div className="p-2 bg-cyan-950/30 rounded-xl border border-cyan-850/40 text-cyan-400">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-slate-100 font-bold text-base leading-none tracking-wide">
              ALCHEMYST AGENT CONSOLE
            </h1>
            <p className="text-[10px] text-slate-500 font-mono mt-1 font-semibold">
              SYSTEM CONSOLE PROTOCOL v1.0
            </p>
          </div>
        </div>

        {/* Global Connection Health Indicators */}
        <div className="flex items-center space-x-4">
          {connectionState === "RECONNECTING" && (
            <div className="flex items-center text-xs text-amber-400 bg-amber-950/20 border border-amber-900/35 px-3 py-1.5 rounded-lg font-mono">
              <RefreshCw className="w-3.5 h-3.5 mr-2 animate-spin" />
              <span>
                Reconnecting (Attempt {reconnectAttempt})...
              </span>
            </div>
          )}

          {connectionState === "RESUMING" && (
            <div className="flex items-center text-xs text-cyan-400 bg-cyan-950/20 border border-cyan-900/35 px-3 py-1.5 rounded-lg font-mono">
              <RefreshCw className="w-3.5 h-3.5 mr-2 animate-spin" />
              <span>Resuming Session State...</span>
            </div>
          )}

          <button
            onClick={handleResetSession}
            className="px-3 py-1.5 bg-[#171a24] hover:bg-[#202534] border border-[#2d3248] text-slate-300 font-mono text-[11px] font-bold rounded-lg transition duration-200"
          >
            RESET SERVER
          </button>
        </div>
      </header>

      {/* Main Console Grid */}
      <main className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-5 p-4 gap-4 bg-[#090a0f]">
        {/* Left Side: Streaming Chat Pane */}
        <div className="lg:col-span-3 h-full overflow-hidden">
          <ChatPanel
            messages={messages}
            inputValue={inputValue}
            setInputValue={setInputValue}
            onSubmit={handleSubmit}
            isConnected={connectionState === "CONNECTED"}
            connectionState={connectionState}
            highlightedElementId={highlightedElementId}
            onHighlightElement={setHighlightedElementId}
          />
        </div>

        {/* Right Side: Split Timeline and Context Inspector */}
        <div className="lg:col-span-2 flex flex-col space-y-4 h-full overflow-hidden">
          {/* Top Half: Context Snapshot Inspector */}
          <div className="flex-1 overflow-hidden">
            <ContextInspector
              contextHistory={contextHistory}
              activeContextId={activeContextId}
              setActiveContextId={setActiveContextId}
            />
          </div>

          {/* Bottom Half: Live Trace Timeline */}
          <div className="flex-1 overflow-hidden">
            <TraceTimeline
              events={groupedEvents}
              highlightedElementId={highlightedElementId}
              onHighlightElement={setHighlightedElementId}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
