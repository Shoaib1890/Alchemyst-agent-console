"use client";

import React, { useRef, useEffect } from "react";
import { ChatMessage } from "../types/protocol";
import { Send, Sparkles, Terminal, CheckCircle2, RefreshCw } from "lucide-react";

interface ChatPanelProps {
  messages: ChatMessage[];
  inputValue: string;
  setInputValue: (val: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  isConnected: boolean;
  connectionState: string;
  highlightedElementId: string | null;
  onHighlightElement: (id: string | null) => void;
}

export default function ChatPanel({
  messages,
  inputValue,
  setInputValue,
  onSubmit,
  isConnected,
  connectionState,
  highlightedElementId,
  onHighlightElement,
}: ChatPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when messages update
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleScrollToTimeline = (seq?: number) => {
    if (seq) {
      const timelineId = `timeline-event-${seq}`;
      onHighlightElement(timelineId);
      const el = document.getElementById(timelineId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#0d0e12] border border-[#1f222e] rounded-xl overflow-hidden shadow-2xl">
      {/* Console Header */}
      <div className="flex items-center justify-between border-b border-[#1f222e] px-4 py-3 bg-[#13151b]">
        <div className="flex items-center space-x-2">
          <Terminal className="w-5 h-5 text-cyan-400" />
          <h2 className="font-semibold text-sm tracking-wide uppercase text-slate-100">Agent Command Center</h2>
        </div>

        {/* Connection Status Badge */}
        <div className="flex items-center space-x-1.5 bg-[#1b1e28] px-2.5 py-1 rounded-full border border-[#2d3142]">
          <span className={`w-2 h-2 rounded-full ${
            connectionState === "CONNECTED" ? "bg-emerald-500 animate-pulse" :
            connectionState === "RECONNECTING" ? "bg-amber-500 animate-pulse" :
            connectionState === "RESUMING" ? "bg-cyan-500 animate-pulse" : "bg-rose-500"
          }`} />
          <span className="text-[10px] font-mono font-bold tracking-wider uppercase text-slate-300">
            {connectionState}
          </span>
        </div>
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4" ref={scrollRef}>
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-4">
            <div className="p-4 bg-cyan-950/20 rounded-full border border-cyan-850/30 text-cyan-400">
              <Sparkles className="w-8 h-8" />
            </div>
            <div>
              <p className="text-slate-300 font-medium text-sm">Welcome to the Alchemyst Agent Console</p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm">
                Type a prompt below to trigger the streaming agent. Try keywords like <code className="text-cyan-400 font-mono">hello</code>, <code className="text-cyan-400 font-mono">report</code>, <code className="text-cyan-400 font-mono">analyze</code>, or <code className="text-cyan-400 font-mono">schema</code>.
              </p>
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.sender === "user" ? "items-end" : "items-start"
              }`}
            >
              {/* Message Meta */}
              <div className="text-[10px] font-mono text-slate-500 mb-1 px-1.5">
                {msg.sender === "user" ? "USER" : "AGENT"} &bull; {new Date(msg.timestamp).toLocaleTimeString()}
              </div>

              {/* Message Content Bubble */}
              {msg.sender === "user" ? (
                <div className="max-w-[75%] bg-gradient-to-r from-cyan-600 to-blue-600 text-white rounded-2xl rounded-tr-none px-4 py-2.5 text-sm shadow-md leading-relaxed select-text">
                  {msg.content}
                </div>
              ) : (
                <div className="max-w-[85%] w-full space-y-3">
                  {msg.blocks.map((block, index) => {
                    const blockId = block.type === "text" && block.seq ? `chat-block-seq-${block.seq}` : `chat-block-${msg.id}-${index}`;
                    const isHighlighted = highlightedElementId === blockId;

                    if (block.type === "text") {
                      return (
                        <div
                          key={index}
                          id={blockId}
                          onClick={() => handleScrollToTimeline(block.seq)}
                          className={`text-slate-200 text-sm leading-relaxed whitespace-pre-wrap transition-all duration-300 rounded-lg p-1.5 cursor-pointer hover:bg-slate-800/10 ${
                            isHighlighted ? "bg-cyan-950/30 border border-cyan-500/50 shadow-[0_0_15px_rgba(6,182,212,0.15)]" : "border border-transparent"
                          }`}
                        >
                          {block.text}
                        </div>
                      );
                    } else {
                      // Tool block
                      const toolId = `chat-tool-${block.call_id}`;
                      const isToolHighlighted = highlightedElementId === toolId;
                      const hasResult = block.status === "completed" && block.result !== undefined;

                      return (
                        <div
                          key={index}
                          id={toolId}
                          onClick={() => handleScrollToTimeline(block.tool_call_seq)}
                          className={`w-full max-w-lg bg-[#11131a] border rounded-xl p-3.5 space-y-2.5 cursor-pointer hover:border-cyan-500/40 transition-all duration-300 group ${
                            isToolHighlighted
                              ? "border-cyan-500 shadow-[0_0_15px_rgba(6,182,212,0.2)] bg-cyan-950/10"
                              : "border-[#1f222e]"
                          }`}
                        >
                          {/* Tool Header */}
                          <div className="flex items-center justify-between border-b border-[#1f222e]/60 pb-2">
                            <div className="flex items-center space-x-2">
                              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                              <span className="font-mono text-xs font-semibold text-slate-300">
                                {block.tool_name}
                              </span>
                            </div>
                            <div className="flex items-center space-x-1.5">
                              {block.status === "completed" ? (
                                <span className="inline-flex items-center text-[10px] font-mono text-emerald-400 bg-emerald-950/20 border border-emerald-900/30 px-2 py-0.5 rounded">
                                  <CheckCircle2 className="w-3 h-3 mr-1" />
                                  SUCCESS
                                </span>
                              ) : (
                                <span className="inline-flex items-center text-[10px] font-mono text-amber-400 bg-amber-950/20 border border-amber-900/30 px-2 py-0.5 rounded animate-pulse">
                                  <RefreshCw className="w-3 h-3 mr-1 animate-spin" />
                                  RUNNING
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Arguments */}
                          <div className="space-y-1">
                            <div className="text-[10px] font-mono text-slate-500">ARGUMENTS</div>
                            <pre className="text-[11px] font-mono bg-[#090a0d] border border-[#1b1e2a] rounded-lg p-2 overflow-x-auto text-slate-350 select-text">
                              {JSON.stringify(block.args, null, 2)}
                            </pre>
                          </div>

                          {/* Result */}
                          {hasResult && (
                            <div className="space-y-1 pt-1.5 border-t border-[#1f222e]/40">
                              <div className="text-[10px] font-mono text-slate-500">RESULT</div>
                              <pre className="text-[11px] font-mono bg-[#090a0d] border border-emerald-950/30 rounded-lg p-2 overflow-x-auto text-emerald-300/95 select-text">
                                {JSON.stringify(block.result, null, 2)}
                              </pre>
                            </div>
                          )}
                        </div>
                      );
                    }
                  })}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Input Tray */}
      <form onSubmit={onSubmit} className="border-t border-[#1f222e] p-3 bg-[#13151b] flex items-center space-x-2">
        <input
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          placeholder="Send a command or query..."
          disabled={!isConnected && connectionState !== "RECONNECTING" && connectionState !== "RESUMING"}
          className="flex-1 bg-[#0a0b0e] border border-[#1f222e] rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-cyan-500/80 transition duration-200 disabled:opacity-40"
        />
        <button
          type="submit"
          disabled={!inputValue.trim() || (!isConnected && connectionState !== "RECONNECTING" && connectionState !== "RESUMING")}
          className="bg-cyan-500 hover:bg-cyan-400 disabled:bg-[#1b1e28] disabled:text-slate-650 disabled:border-[#262939] text-black font-bold p-2.5 rounded-xl border border-transparent transition duration-200 shadow-lg"
        >
          <Send className="w-4.5 h-4.5" />
        </button>
      </form>
    </div>
  );
}
