"use client";

import React, { useState, useMemo } from "react";
import { computeDiff, DiffNode } from "../lib/diffEngine";
import { ChevronRight, ChevronDown, History, Search } from "lucide-react";

interface ContextInspectorProps {
  // Map of context_id -> array of raw data snapshots
  contextHistory: Record<string, Array<Record<string, unknown>>>;
  activeContextId: string | null;
  setActiveContextId: (id: string | null) => void;
}

export default function ContextInspector({
  contextHistory,
  activeContextId,
  setActiveContextId,
}: ContextInspectorProps) {
  // Scrubber index for each context_id
  const [scrubberIndices, setScrubberIndices] = useState<Record<string, number>>({});
  const [filterQuery, setFilterQuery] = useState("");

  const contextIds = useMemo(() => Object.keys(contextHistory), [contextHistory]);

  // Set first context_id as active if none is active
  React.useEffect(() => {
    if (!activeContextId && contextIds.length > 0) {
      setActiveContextId(contextIds[0]);
    }
  }, [contextIds, activeContextId, setActiveContextId]);

  const activeHistory = activeContextId ? contextHistory[activeContextId] || [] : [];
  const activeIndex = activeContextId ? scrubberIndices[activeContextId] ?? Math.max(0, activeHistory.length - 1) : 0;

  // Bound index safely
  const currentIndex = Math.min(activeIndex, Math.max(0, activeHistory.length - 1));

  const currentSnapshot = activeHistory[currentIndex];
  const previousSnapshot = currentIndex > 0 ? activeHistory[currentIndex - 1] : undefined;

  // Compute diff between current and previous snapshot
  const diffTree = useMemo(() => {
    if (!currentSnapshot) return null;
    return computeDiff(previousSnapshot ?? {}, currentSnapshot);
  }, [currentSnapshot, previousSnapshot]);

  const handleIndexChange = (idx: number) => {
    if (!activeContextId) return;
    setScrubberIndices((prev) => ({
      ...prev,
      [activeContextId]: idx,
    }));
  };

  return (
    <div className="flex flex-col h-full bg-[#0d0e12] border border-[#1f222e] rounded-xl overflow-hidden shadow-2xl text-slate-200">
      {/* Tab Header */}
      <div className="flex items-center justify-between border-b border-[#1f222e] px-4 py-3 bg-[#13151b]">
        <div className="flex items-center space-x-2">
          <History className="w-5 h-5 text-cyan-400" />
          <h2 className="font-semibold text-sm tracking-wide uppercase text-slate-100">Context Inspector</h2>
        </div>
        
        {/* Context Selector Dropdown */}
        {contextIds.length > 0 && (
          <select
            value={activeContextId || ""}
            onChange={(e) => setActiveContextId(e.target.value)}
            className="bg-[#1b1e28] border border-[#2d3142] text-xs rounded-md px-2 py-1 text-slate-200 focus:outline-none focus:border-cyan-500"
          >
            {contextIds.map((id) => (
              <option key={id} value={id}>
                {id} ({contextHistory[id].length} updates)
              </option>
            ))}
          </select>
        )}
      </div>

      {contextIds.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-500">
          <p className="text-sm">No context snapshots loaded yet.</p>
          <p className="text-xs mt-1 text-slate-600">Context snapshots are pushed by the agent at the start or during response runs.</p>
        </div>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* History Scrubber Controls */}
          {activeHistory.length > 1 && (
            <div className="px-4 py-3 bg-[#13151b]/50 border-b border-[#1f222e] flex flex-col space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Snapshot History</span>
                <span className="font-mono text-cyan-400 bg-cyan-950/40 px-2 py-0.5 rounded border border-cyan-850/50">
                  {currentIndex + 1} / {activeHistory.length}
                </span>
              </div>
              <div className="flex items-center space-x-3">
                <button
                  disabled={currentIndex === 0}
                  onClick={() => handleIndexChange(currentIndex - 1)}
                  className="px-2 py-1 bg-[#1b1e28] hover:bg-[#252a39] disabled:opacity-35 disabled:hover:bg-[#1b1e28] rounded text-xs transition duration-200 border border-[#2a2f42]"
                >
                  Prev
                </button>
                <input
                  type="range"
                  min="0"
                  max={activeHistory.length - 1}
                  value={currentIndex}
                  onChange={(e) => handleIndexChange(Number(e.target.value))}
                  className="flex-1 accent-cyan-500 h-1 bg-[#1b1e28] rounded-lg cursor-pointer"
                />
                <button
                  disabled={currentIndex === activeHistory.length - 1}
                  onClick={() => handleIndexChange(currentIndex + 1)}
                  className="px-2 py-1 bg-[#1b1e28] hover:bg-[#252a39] disabled:opacity-35 disabled:hover:bg-[#1b1e28] rounded text-xs transition duration-200 border border-[#2a2f42]"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {/* Quick Search */}
          <div className="px-4 py-2 border-b border-[#1f222e]/60 bg-[#0d0e12] flex items-center space-x-2">
            <Search className="w-3.5 h-3.5 text-slate-500" />
            <input
              type="text"
              placeholder="Search keys..."
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              className="bg-transparent text-xs w-full text-slate-200 focus:outline-none placeholder-slate-600"
            />
            {filterQuery && (
              <button
                onClick={() => setFilterQuery("")}
                className="text-xs text-slate-500 hover:text-slate-350"
              >
                Clear
              </button>
            )}
          </div>

          {/* Diff Tree View */}
          <div className="flex-1 overflow-auto p-4 font-mono text-xs select-none">
            {diffTree ? (
              <div className="tree-root space-y-1">
                {diffTree.status === "nested" && diffTree.children ? (
                  Object.entries(diffTree.children)
                    .filter(([key]) => key.toLowerCase().includes(filterQuery.toLowerCase()))
                    .map(([key, val]) => (
                      <JSONTreeNode key={key} label={key} node={val} depth={0} />
                    ))
                ) : (
                  <JSONTreeNode label="root" node={diffTree} depth={0} />
                )}
              </div>
            ) : (
              <div className="text-slate-500 italic">No diff tree computed.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Recursive TreeNode Component for Lazy Rendering ────────────

interface JSONTreeNodeProps {
  label: string;
  node: DiffNode;
  depth: number;
}

function JSONTreeNode({ label, node, depth }: JSONTreeNodeProps) {
  const [isExpanded, setIsExpanded] = useState(depth === 0);

  const { status, children, value, oldValue } = node;

  const hasChildren = status === "nested" && children && Object.keys(children).length > 0;

  // Styling based on DiffStatus
  let lineClass = "hover:bg-[#1a1c27]/40 rounded px-1 py-0.5 flex items-start space-x-1.5 transition-all duration-150";
  let labelClass = "text-slate-400 font-medium";
  let statusBadge = "";

  if (status === "added") {
    lineClass += " bg-emerald-950/20 text-emerald-300 border-l-2 border-emerald-500";
    labelClass = "text-emerald-400 font-semibold";
    statusBadge = " +";
  } else if (status === "removed") {
    lineClass += " bg-rose-950/20 text-rose-300 border-l-2 border-rose-500 line-through opacity-85";
    labelClass = "text-rose-450";
    statusBadge = " -";
  } else if (status === "changed") {
    lineClass += " bg-amber-950/25 text-amber-300 border-l-2 border-amber-500";
    labelClass = "text-amber-400 font-semibold";
  }

  const renderValueSummary = () => {
    if (status === "nested") {
      if (children && Array.isArray(value)) {
        return <span className="text-slate-500">{`[${Object.keys(children).length}]`}</span>;
      }
      return <span className="text-slate-500">{`{...}`}</span>;
    }

    if (status === "changed") {
      return (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <span className="text-rose-400 line-through bg-rose-950/30 px-1 py-0.2 rounded">
            {formatPrimitive(oldValue)}
          </span>
          <span className="text-slate-500">→</span>
          <span className="text-emerald-300 bg-emerald-950/30 px-1 py-0.2 rounded">
            {formatPrimitive(value)}
          </span>
        </span>
      );
    }

    const valToRender = status === "removed" ? oldValue : value;
    return <span className="text-slate-350">{formatPrimitive(valToRender)}</span>;
  };

  const toggleExpand = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (hasChildren) {
      setIsExpanded(!isExpanded);
    }
  };

  return (
    <div className="flex flex-col select-none">
      <div 
        className={`${lineClass} cursor-pointer`}
        onClick={toggleExpand}
        style={{ paddingLeft: `${depth * 14 + 4}px` }}
      >
        <span className="flex items-center w-4 h-4 text-slate-500 justify-center">
          {hasChildren ? (
            isExpanded ? <ChevronDown className="w-3.5 h-3.5 text-cyan-400" /> : <ChevronRight className="w-3.5 h-3.5" />
          ) : (
            <span className="w-1.5 h-1.5 rounded-full bg-slate-700" />
          )}
        </span>

        <span className={labelClass}>{label}:</span>
        
        {statusBadge && (
          <span className="text-[9px] font-bold uppercase tracking-wider px-1 py-0.1 rounded bg-slate-800 text-slate-400 mr-1.5 scale-90 origin-left">
            {statusBadge}
          </span>
        )}

        <div className="flex-1 break-all select-text">{renderValueSummary()}</div>
      </div>

      {hasChildren && isExpanded && children && (
        <div className="flex flex-col space-y-0.5 mt-0.5">
          {Object.entries(children).map(([childKey, childNode]) => (
            <JSONTreeNode
              key={childKey}
              label={childKey}
              node={childNode}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function formatPrimitive(val: unknown): string {
  if (val === null) return "null";
  if (val === undefined) return "undefined";
  if (typeof val === "string") return `"${val}"`;
  if (typeof val === "boolean") return val ? "true" : "false";
  if (typeof val === "object") {
    if (Array.isArray(val)) return `[Array(${val.length})]`;
    return "{Object}";
  }
  return String(val);
}
