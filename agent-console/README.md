# Alchemyst Agent Console

The **Agent Console** is a Next.js (App Router) real-time dashboard designed to connect to the provided mock AI agent server. It features streaming responses, mid-stream tool execution interrupts, a live trace timeline of all protocol messages, a nested JSON context diff inspector, and self-recovering socket connection management under simulated network chaos.

---

## Architectural Summary
The application separates the raw network protocol from the React render cycle using the [AgentProtocolClient](file:///c:/Users/Shoai/hiring/June-2026_FullStackAI/agent-console/src/lib/AgentProtocolClient.ts), which manages message deduplication, sequence-based reordering, heartbeats, and exponential backoff reconnection. React components ingest state changes via custom callbacks and utilize a block-level messaging structure to render token streams and tool interrupts seamlessly without DOM reflow or layout jumps.

---

## State Machine Diagram
The WebSocket connection lifecycle transitions through the following states to recover and replay session history gracefully:

```mermaid
stateDiagram-v2
    [*] --> DISCONNECTED
    DISCONNECTED --> CONNECTING : connect()
    CONNECTING --> CONNECTED : onopen (Fresh Session)
    CONNECTING --> DISCONNECTED : onerror / onclose
    CONNECTED --> RECONNECTING : onclose (Unexpected) / onerror
    RECONNECTING --> CONNECTING : Retry Backoff Delay Elapsed
    RECONNECTING --> DISCONNECTED : disconnect() (Explicit)
    CONNECTING --> RESUMING : onopen (Reconnected)
    RESUMING --> CONNECTED : 150ms Replay Idle Timeout
    RESUMING --> RECONNECTING : onclose / onerror
    CONNECTED --> DISCONNECTED : disconnect() (Explicit)
```

---

## Quick Start Guide

### Prerequisites
- **Node.js 20+** installed.
- Dependencies installed in both `agent-server` and `agent-console`.

### 1. Start the Mock Agent Server
Run the agent server in a terminal window:
```bash
cd agent-server
npm install
npm run dev
# To test chaos mode:
# node dist/index.js --mode chaos
```

### 2. Start the Agent Console Web App
In a separate terminal window:
```bash
cd agent-console
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser to view the console.

---

## Validation & Verification

### Run Unit Tests
To run the sequencing, buffering, and JSON diff engine tests:
```bash
cd agent-console
npx vitest run
```

### Run ESLint Linter
To verify static analysis and strict TypeScript typing compliance:
```bash
cd agent-console
npm run lint
```
*(The codebase is configured in TS Strict mode and is fully lint-clean.)*
