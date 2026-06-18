# Architecture & System Design Decisions

## 1. Sequence-Based Ordering & Deduplication
To handle out-of-order and duplicate messages sent under chaos mode, we implement a sequence-aware reordering buffer in the [AgentProtocolClient](file:///c:/Users/Shoai/hiring/June-2026_FullStackAI/agent-console/src/lib/AgentProtocolClient.ts).

- **Data Structure:** We use a standard JavaScript `Map<number, ServerMessage>` as our reordering buffer.
- **Rationale:** 
  - **O(1) Operations:** A hash map allows insertion, lookup, and deletion in O(1) time. This is highly critical when messages are streaming in at a rate of 30+ frames per second.
  - **Efficient Gap Verification:** On receiving a message, we verify if its sequence matches `expectedSeq` (which is `lastProcessedSeq + 1`). If it's larger (a gap exists), we buffer it: `reorderBuffer.set(seq, message)`. Once the gap is filled, we flush the buffer sequentially by checking `reorderBuffer.has(expectedSeq)` in a simple `while` loop, processing and deleting items as we go.
  - **Deduplication:** We discard any message where `seq <= lastProcessedSeq` in O(1), ensuring that duplicate frames are never re-processed.

---

## 2. Preventing Layout Shift During Tool Interruptions
A critical challenge of the protocol is pausing token streaming mid-sentence to execute a tool, rendering a tool card, and resuming. We prevent layout shifts (CLS) using the following rendering strategy:

- **Block-Based Message Structure:** In `page.tsx` and [ChatPanel](file:///c:/Users/Shoai/hiring/June-2026_FullStackAI/agent-console/src/components/ChatPanel.tsx), messages are not stored as raw strings. Instead, they are parsed into structured "blocks":
  ```typescript
  export type ChatBlock =
    | { type: "text"; text: string; seq?: number }
    | { type: "tool"; call_id: string; tool_name: string; args: Record<string, unknown>; ... }
  ```
- **Flicker-Free Suspends:** When a `TOOL_CALL` arrives, the previous text block is frozen. A new tool block is appended to the message's `blocks` array. In the DOM, blocks are rendered as standard block-level elements inside a flex column (`flex flex-col space-y-3`). 
- **In-Place Updates:** When `TOOL_RESULT` arrives, we map over the message's `blocks` array, locate the tool block matching the `call_id`, and update its status to `"completed"` while attaching the `result`. This updates the existing DOM element in-place without reflowing or changing the positions of neighboring text blocks.
- **Scroll Pinning:** We utilize standard scroll height comparisons to keep the chat scrolled to the bottom during streaming, but disable automatic scrolls if the user manually scrolls up to read past history.

---

## 3. Reconnection & State Recovery
To make network drops completely invisible to the user, we track the connection status and reconstruct lost messages upon reconnection:

- **Consumed vs. Received Tracking:** The UI only increments `lastProcessedSeq` when a message has been successfully executed, processed, and written to React state. The underlying socket layer does not acknowledge or store messages independently from the UI loop.
- **RESUME Playback:** Upon reconnection, the client automatically sends a `RESUME` message carrying the `lastProcessedSeq` as the very first packet. The server then replays all messages starting from `lastProcessedSeq + 1`.
- **Seamless Merging:** Because the replayed messages pass through our out-of-order buffer and deduplication check, any messages that were already processed (but re-sent due to network uncertainty) are discarded, while actual missing messages are stitched seamlessly into the DOM.
- **Interactive Offline Mode:** When the connection drops, we transition the UI to a `RECONNECTING` state and show a non-blocking indicator. The input box is disabled, but the user is free to scroll, copy text, inspect past context, and expand timeline events.

---

## 4. Scaling to 50 Concurrent Streams (Operations Dashboard)
If this application needed to monitor 50 concurrent agent streams on a single screen, the current architecture would bottleneck on React rendering performance and CPU cycles. We would apply the following optimizations:

1. **List Virtualization:** Render only the streams currently visible in the user's viewport (using libraries like `react-window` or `react-virtualized`). This keeps the DOM size small and prevents layout computation overhead.
2. **State Batching / Throttle Updates:** Updating React state for every individual token on 50 streams will block the main thread. We would implement a centralized store (e.g., Zustand) with a throttle mechanism. Incoming tokens would be stored in a memory queue and flushed to the state in batches every 80–100ms.
3. **Web Workers:** Move the `AgentProtocolClient` connection, reordering, deduplication, and JSON diffing logic out of the main thread and into a **Web Worker**. The Web Worker processes the raw WebSocket frames and transmits clean, structured render frames to the main thread via `postMessage`.
4. **WebSocket Multiplexing:** Rather than opening 50 TCP connections, we would multiplex all 50 agent channels over a single WebSocket connection using a `channel_id` or `stream_id` tag in the frames.

---

## 5. Scaling to 100x Longer Responses (Full Document Generation)
If the agent's responses were 100x longer (e.g., generating multi-page articles or complete technical documents), we would adjust the following:

1. **Incremental Markdown Rendering:** Instead of re-parsing the entire accumulated markdown text block whenever a new token arrives, we would use an incremental Markdown parser (like a modified `marked` or custom parser) that only parses the newly appended tokens or processes chunks.
2. **Sliding Memory Window:** Keep only the most recent document pages/sections in active React memory. Older sections would be serialized and pushed to a local cache (like IndexedDB) and re-loaded on-demand when the user scrolls up.
3. **Line-Based Patching:** For large text/code bodies, instead of sending the entire text again, we would implement a patch-based protocol (similar to Operational Transformations or Myers Diff) to stream localized updates instead of continuous appends.
4. **Off-thread Diffing:** For massive context snapshots (50MB+), calculating deep object diffs in the React render cycle would freeze the screen. We would offload the diff engine to a Web Worker, lazy-load nested tree nodes, and perform paginated rendering of the Context Inspector.
