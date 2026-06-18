// ─────────────────────────────────────────────────────────────
// Protocol type definitions for the Agent Console
// Matches the agent-server protocol specification.
// ─────────────────────────────────────────────────────────────

// Server → Client Messages
export interface TokenMessage {
  type: "TOKEN";
  seq: number;
  text: string;
  stream_id: string;
}

export interface ToolCallMessage {
  type: "TOOL_CALL";
  seq: number;
  call_id: string;
  tool_name: string;
  args: Record<string, unknown>;
  stream_id: string;
}

export interface ToolResultMessage {
  type: "TOOL_RESULT";
  seq: number;
  call_id: string;
  result: Record<string, unknown>;
  stream_id: string;
}

export interface ContextSnapshotMessage {
  type: "CONTEXT_SNAPSHOT";
  seq: number;
  context_id: string;
  data: Record<string, unknown>;
}

export interface PingMessage {
  type: "PING";
  seq: number;
  challenge: string;
}

export interface StreamEndMessage {
  type: "STREAM_END";
  seq: number;
  stream_id: string;
}

export interface ErrorMessage {
  type: "ERROR";
  seq: number;
  code: string;
  message: string;
}

export type ServerMessage =
  | TokenMessage
  | ToolCallMessage
  | ToolResultMessage
  | ContextSnapshotMessage
  | PingMessage
  | StreamEndMessage
  | ErrorMessage;

// Client → Server Messages
export interface UserMessagePayload {
  type: "USER_MESSAGE";
  content: string;
}

export interface PongPayload {
  type: "PONG";
  echo: string;
}

export interface ResumePayload {
  type: "RESUME";
  last_seq: number;
}

export interface ToolAckPayload {
  type: "TOOL_ACK";
  call_id: string;
}

export type ClientMessage =
  | UserMessagePayload
  | PongPayload
  | ResumePayload
  | ToolAckPayload;

// UI Internal States
export type ConnectionState = "DISCONNECTED" | "CONNECTING" | "CONNECTED" | "RECONNECTING" | "RESUMING";

export interface ChatMessage {
  id: string; // unique ID (e.g. user_message_xxx or s_xxx)
  sender: "user" | "agent";
  content: string;
  blocks: ChatBlock[];
  timestamp: number;
}

export type ChatBlock =
  | { type: "text"; text: string; seq?: number }
  | { 
      type: "tool"; 
      call_id: string; 
      tool_name: string; 
      args: Record<string, unknown>; 
      result?: Record<string, unknown>; 
      status: "pending" | "completed";
      tool_call_seq?: number;
      tool_result_seq?: number;
    };


export interface TimelineEvent {
  seq: number;
  timestamp: number;
  type: ServerMessage["type"] | "PONG" | "SENT_USER_MESSAGE" | "RESUME";
  summary: string;
  detail: Record<string, unknown>;
  stream_id?: string;
  call_id?: string;
}

export interface GroupedTokenEvent {
  type: "grouped_tokens";
  stream_id: string;
  events: TimelineEvent[];
  tokenCount: number;
  text: string;
  durationMs: number;
  seqRange: [number, number];
  timestamp: number;
}

export interface SingleTimelineEvent {
  type: "single";
  event: TimelineEvent;
  timestamp: number;
}

export type GroupedEvent = GroupedTokenEvent | SingleTimelineEvent;

