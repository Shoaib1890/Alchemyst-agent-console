"use client";

import React, { useState, useMemo } from "react";
import { GroupedEvent } from "../types/protocol";
import { ListFilter, ChevronRight, ChevronDown, Activity } from "lucide-react";

interface TraceTimelineProps {
  events: GroupedEvent[];
  highlightedElementId: string | null;
  onHighlightElement: (id: string | null) => void;
}

export default function TraceTimeline({
  events,
  highlightedElementId,
  onHighlightElement,
}: TraceTimelineProps) {
  const [filterType, setFilterType] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedTokens, setExpandedTokens] = useState<Record<string, boolean>>({});

  // 1. Filter & Search grouped list directly
  const filteredEvents = useMemo(() => {
    return events.filter((item) => {
      // Type filtering
      if (filterType !== "all") {
        if (item.type === "grouped_tokens" && filterType !== "TOKEN") return false;
        if (item.type === "single" && item.event.type !== filterType) return false;
      }

      // Search query filter
      if (searchQuery.trim() !== "") {
        const query = searchQuery.toLowerCase();
        if (item.type === "grouped_tokens") {
          return item.text.toLowerCase().includes(query) || item.stream_id.toLowerCase().includes(query);
        } else {
          const contentStr = JSON.stringify(item.event.detail).toLowerCase();
          const summaryStr = item.event.summary.toLowerCase();
          const typeStr = item.event.type.toLowerCase();
          return contentStr.includes(query) || summaryStr.includes(query) || typeStr.includes(query);
        }
      }

      return true;
    });
  }, [events, filterType, searchQuery]);

  const toggleTokenExpand = (streamId: string) => {
    setExpandedTokens((prev) => ({
      ...prev,
      [streamId]: !prev[streamId],
    }));
  };

  const handleRowClick = (item: GroupedEvent) => {
    if (item.type === "single") {
      const callId = item.event.call_id;
      const seq = item.event.seq;
      
      // If it's a tool event, highlight tool card in chat
      if (callId) {
        const chatToolId = `chat-tool-${callId}`;
        onHighlightElement(chatToolId);
        const el = document.getElementById(chatToolId);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      } else {
        // Highlight corresponding text block or sequence
        const timelineId = `timeline-event-${seq}`;
        onHighlightElement(timelineId);
      }
    } else {
      // Grouped tokens click: highlight the text block matching the start seq
      const startSeq = item.seqRange[0];
      const chatBlockId = `chat-block-seq-${startSeq}`;
      onHighlightElement(chatBlockId);
      const el = document.getElementById(chatBlockId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#0d0e12] border border-[#1f222e] rounded-xl overflow-hidden shadow-2xl text-slate-200">
      {/* Timeline Header */}
      <div className="flex items-center justify-between border-b border-[#1f222e] px-4 py-3 bg-[#13151b]">
        <div className="flex items-center space-x-2">
          <Activity className="w-5 h-5 text-cyan-400" />
          <h2 className="font-semibold text-sm tracking-wide uppercase text-slate-100">Trace Timeline</h2>
        </div>
        <div className="text-[10px] font-mono font-bold bg-[#1b1e28] border border-[#2d3142] px-2 py-0.5 rounded text-slate-400">
          {events.length} BLOCKS
        </div>
      </div>

      {/* Filter Tray */}
      <div className="p-3 bg-[#13151b]/40 border-b border-[#1f222e] flex flex-col space-y-2 md:flex-row md:space-y-0 md:space-x-2">
        <div className="flex-1 flex items-center bg-[#090a0d] border border-[#1f222e] rounded-lg px-2.5 py-1">
          <ListFilter className="w-3.5 h-3.5 text-slate-500 mr-2" />
          <input
            type="text"
            placeholder="Search trace..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="bg-transparent text-xs w-full text-slate-300 focus:outline-none placeholder-slate-650"
          />
        </div>

        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="bg-[#1b1e28] border border-[#1f222e] text-xs rounded-lg px-2.5 py-1 text-slate-300 focus:outline-none focus:border-cyan-500"
        >
          <option value="all">All Events</option>
          <option value="TOKEN">Tokens</option>
          <option value="TOOL_CALL">Tool Calls</option>
          <option value="TOOL_RESULT">Tool Results</option>
          <option value="CONTEXT_SNAPSHOT">Context Snapshots</option>
          <option value="PING">PINGS</option>
          <option value="PONG">PONGS</option>
          <option value="ERROR">Errors</option>
        </select>
      </div>

      {/* Scrollable Timeline List */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 relative font-mono text-[11px]">
        {filteredEvents.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 p-6">
            <p className="text-xs">No events found matching current criteria.</p>
          </div>
        ) : (
          filteredEvents.map((item, idx) => {
            const isGroup = item.type === "grouped_tokens";
            const seq = isGroup ? item.seqRange[0] : item.event.seq;
            const elementId = `timeline-event-${seq}`;
            const isHighlighted = highlightedElementId === elementId;

            // Highlight border and shadow classes
            const baseHighlightClass = isHighlighted
              ? "border-cyan-500/80 bg-cyan-950/15 shadow-[0_0_15px_rgba(6,182,212,0.15)] border-2 scale-[1.01]"
              : "border-[#1f222e] hover:bg-[#151722]/30 border";

            // Visual link styling for Tool Call & Result
            let customBorderClass = "";
            let indentClass = "";
            let connectorIcon = null;

            if (!isGroup) {
              if (item.event.type === "TOOL_CALL") {
                customBorderClass = " border-l-4 border-l-cyan-500/80";
              } else if (item.event.type === "TOOL_RESULT") {
                customBorderClass = " border-l-4 border-l-emerald-500/80 bg-emerald-950/5";
                indentClass = " ml-6";
                connectorIcon = (
                  <span className="text-emerald-500/70 mr-1.5 font-bold">↳</span>
                );
              }
            }

            return (
              <div
                key={idx}
                id={elementId}
                onClick={() => handleRowClick(item)}
                className={`p-3 rounded-lg flex flex-col space-y-1.5 cursor-pointer transition-all duration-200 group relative ${baseHighlightClass} ${customBorderClass} ${indentClass}`}
              >
                {/* Visual indicator bar */}
                <div className="flex items-center justify-between text-[10px] text-slate-500">
                  <div className="flex items-center space-x-1.5">
                    {connectorIcon}
                    <span className="text-slate-650 bg-slate-900 px-1 py-0.2 rounded border border-slate-800 font-bold">
                      #{seq}
                    </span>
                    <span className="font-semibold uppercase text-slate-400">
                      {isGroup ? "TOKEN STREAM" : item.event.type}
                    </span>
                  </div>
                  <span>
                    {new Date(item.timestamp).toLocaleTimeString() +
                      "." +
                      String(item.timestamp % 1000).padStart(3, "0")}
                  </span>
                </div>

                {isGroup ? (
                  /* Render Grouped Tokens Row */
                  <div className="flex flex-col space-y-1.5">
                    <div 
                      className="flex items-center justify-between text-slate-300 font-medium cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleTokenExpand(item.stream_id);
                      }}
                    >
                      <div className="flex items-center space-x-1">
                        {expandedTokens[item.stream_id] ? (
                          <ChevronDown className="w-3.5 h-3.5 text-cyan-400" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                        )}
                        <span>
                          Streamed {item.tokenCount} tokens ({ (item.durationMs / 1000).toFixed(2) }s)
                        </span>
                      </div>
                      <span className="text-[9px] text-slate-500 font-mono">
                        ID: {item.stream_id}
                      </span>
                    </div>

                    {expandedTokens[item.stream_id] && (
                      <div className="bg-[#090a0d] border border-[#1b1e2a] rounded p-2 text-slate-400 break-all select-text whitespace-pre-wrap max-h-36 overflow-y-auto">
                        {item.text}
                      </div>
                    )}
                  </div>
                ) : (
                  /* Render Single Event Row */
                  <div className="flex flex-col space-y-1.5">
                    <div className="text-slate-200 font-medium">
                      {item.event.summary}
                    </div>

                    {/* Meta/detail tags */}
                    <div className="flex flex-wrap gap-1">
                      {item.event.stream_id && (
                        <span className="bg-[#1b1e28] text-[9px] text-slate-450 px-1.5 py-0.5 rounded border border-[#2d3142]">
                          STREAM: {item.event.stream_id}
                        </span>
                      )}
                      {item.event.call_id && (
                        <span className="bg-cyan-950/20 text-[9px] text-cyan-400 px-1.5 py-0.5 rounded border border-cyan-900/30">
                          CALL: {item.event.call_id}
                        </span>
                      )}
                    </div>

                    {/* Expandable/inspectable JSON payload */}
                    {Object.keys(item.event.detail).length > 0 && (
                      <pre className="text-[10px] bg-[#090a0d] border border-[#1b1e2a] rounded p-2 overflow-x-auto text-slate-400 select-text max-h-36">
                        {JSON.stringify(item.event.detail, null, 2)}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

