import { useState, useEffect, useRef, useCallback } from 'react';
import { Eye, Highlighter, RotateCcw, Copy, Maximize2, X, Play } from 'lucide-react';
import { motion, AnimatePresence, useDragControls } from 'motion/react';
import { createClient } from '@supabase/supabase-js';

let supabase: any;
try {
  supabase = createClient(
    'https://ghpmcjozeubrmiuzyfey.supabase.co',
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdocG1jam96ZXVicm1pdXp5ZmV5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc5MjYzMjYsImV4cCI6MjA5MzUwMjMyNn0.3UHkakDeyj6bDdDo5DcoiLWLMxCmdPc1KaZ7sZNSV6w'
  );
} catch(e) {
  supabase = { channel: () => ({ on: () => ({ on: () => ({ subscribe: () => ({}) }) }), unsubscribe: () => {} }) };
}

const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'https://tty-live1.vercel.app';

interface BufferLine { time: string; data: string; }

export default function App() {
  const [isLive, setIsLive] = useState(true);
  const [isRewindOpen, setIsRewindOpen] = useState(false);
  const [isHighlightMode, setIsHighlightMode] = useState(false);
  const [viewerCount, setViewerCount] = useState(0);
  const [sessionEnded, setSessionEnded] = useState<{ duration: number; peakViewers: number } | null>(null);
  const [terminalLines, setTerminalLines] = useState<string[]>([]);
  const [rewindLines, setRewindLines] = useState<BufferLine[]>([]);
  const [lastCommand, setLastCommand] = useState('');
  const [copied, setCopied] = useState(false);
  const [highlightedLine, setHighlightedLine] = useState<number | null>(null);
  const [pillPos, setPillPos] = useState({ x: 0, y: 0 });
  const [isEdged, setIsEdged] = useState<'left' | 'right' | null>(null);
  const [pillVisible, setPillVisible] = useState(true);
  const terminalRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const dragStartPos = useRef({ x: 0, y: 0 });
  const isDragging = useRef(false);

  const sessionId = window.location.pathname.split('/').pop() || '';

  const stripAnsi = (str: string) => str.replace(/\x1b\[[0-9;]*[mGKHFABCDEFGHJKSTfnRhlMsu]/g, '');

  useEffect(() => {
    if (!sessionId) return;
    const channel = supabase.channel(`session:${sessionId}`)
      .on('broadcast', { event: 'terminal_data' }, ({ payload }: any) => {
        const cleaned = stripAnsi(payload.data);
        const newLines = cleaned.split('\n').filter((l: string) => l.length > 0);
        if (newLines.length) {
          setTerminalLines(prev => [...prev.slice(-2000), ...newLines]);
          const cmds = newLines.filter((l: string) => l.trim().startsWith('$'));
          if (cmds.length) setLastCommand(cmds[cmds.length - 1]);
          setTimeout(() => {
            if (terminalRef.current) terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
          }, 50);
        }
      })
      .on('broadcast', { event: 'viewer_count' }, ({ payload }: any) => setViewerCount(payload.count))
      .on('broadcast', { event: 'session_stopped' }, ({ payload }: any) => {
        setIsLive(false);
        setSessionEnded(payload);
      })
      .subscribe();
    return () => { channel.unsubscribe(); };
  }, [sessionId]);

  const handleRewindOpen = () => {
    setIsRewindOpen(true);
    fetch(`${SERVER_URL}/api?path=stream-rewind&session_id=${sessionId}`)
      .then(r => r.json())
      .then(rows => setRewindLines(Array.isArray(rows) ? rows.map((r: any) => ({ time: r.created_at, data: r.chunk })) : []))
      .catch(() => {});
  };

  const handleHighlightLine = useCallback((lineIndex: number) => {
    if (!isHighlightMode) return;
    setHighlightedLine(lineIndex);
    fetch(`${SERVER_URL}/api?path=stream-highlight`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId, line_index: lineIndex })
    }).catch(() => {});
    setTimeout(() => setHighlightedLine(null), 2000);
  }, [isHighlightMode, sessionId]);

  const copyLastCommand = () => {
    if (!lastCommand) return;
    navigator.clipboard.writeText(lastCommand);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const formatDuration = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  // Draggable pill logic
  const handlePillDragStart = (e: React.TouchEvent | React.MouseEvent) => {
    isDragging.current = true;
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    dragStartPos.current = { x: clientX - pillPos.x, y: clientY - pillPos.y };
  };

  const handlePillDragMove = useCallback((e: TouchEvent | MouseEvent) => {
    if (!isDragging.current) return;
    const clientX = 'touches' in e ? e.touches[0].clientX : (e as MouseEvent).clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : (e as MouseEvent).clientY;
    const newX = clientX - dragStartPos.current.x;
    const newY = clientY - dragStartPos.current.y;
    const screenW = window.innerWidth;
    const edgeThreshold = 60;

    if (clientX < edgeThreshold) {
      setIsEdged('left');
      setPillVisible(false);
    } else if (clientX > screenW - edgeThreshold) {
      setIsEdged('right');
      setPillVisible(false);
    } else {
      setIsEdged(null);
      setPillVisible(true);
      setPillPos({ x: newX, y: newY });
    }
  }, []);

  const handlePillDragEnd = useCallback(() => {
    isDragging.current = false;
  }, []);

  useEffect(() => {
    window.addEventListener('touchmove', handlePillDragMove);
    window.addEventListener('touchend', handlePillDragEnd);
    window.addEventListener('mousemove', handlePillDragMove);
    window.addEventListener('mouseup', handlePillDragEnd);
    return () => {
      window.removeEventListener('touchmove', handlePillDragMove);
      window.removeEventListener('touchend', handlePillDragEnd);
      window.removeEventListener('mousemove', handlePillDragMove);
      window.removeEventListener('mouseup', handlePillDragEnd);
    };
  }, [handlePillDragMove, handlePillDragEnd]);

  const pullOutFromEdge = () => {
    setIsEdged(null);
    setPillVisible(true);
    setPillPos({ x: window.innerWidth / 2 - 100, y: window.innerHeight - 120 });
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-void-black text-canvas-white font-mono overflow-hidden">
      {/* Top Bar */}
      <header className="h-12 px-4 flex items-center justify-between border-b border-iron bg-void-black shrink-0 z-50">
        <div className="flex items-center gap-3">
          <div className="w-5 h-5 bg-canvas-white flex items-center justify-center rounded-sm">
            <span className="text-void-black font-bold text-[9px]">tty</span>
          </div>
          <span className="font-bold text-[13px] tracking-tight text-canvas-white">tty.live</span>
          <div className="w-px h-4 bg-iron" />
          <span className="text-[11px] text-ash-gray uppercase tracking-widest">Session {sessionId}</span>
        </div>
        <div className="flex items-center gap-3">
          {isLive ? (
            <div className="flex items-center gap-1.5">
              <div className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-500 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
              </div>
              <span className="text-[11px] font-bold tracking-widest text-green-500 uppercase">LIVE</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 opacity-40">
              <div className="w-2 h-2 bg-ash-gray rounded-full" />
              <span className="text-[11px] font-bold text-ash-gray uppercase">ENDED</span>
            </div>
          )}
          <div className="flex items-center gap-1.5 bg-white/5 px-2 py-1 rounded-full">
            <Eye size={11} className="text-ash-gray" />
            <span className="text-[12px] font-mono text-canvas-white">{viewerCount}</span>
          </div>
        </div>
      </header>

      {/* Terminal */}
      <main className="relative flex-1 overflow-hidden">
        <div
          ref={terminalRef}
          className={`absolute inset-0 p-4 font-mono text-[13px] leading-relaxed overflow-y-auto bg-void-black text-green-400 ${isHighlightMode ? 'cursor-crosshair' : ''}`}
        >
          {terminalLines.length === 0 ? (
            <div className="text-ash-gray/50 text-sm">Waiting for terminal output...</div>
          ) : (
            terminalLines.map((line, i) => (
              <div
                key={i}
                onClick={() => handleHighlightLine(i)}
                className={`mb-0.5 whitespace-pre-wrap break-all transition-colors ${
                  highlightedLine === i ? 'bg-yellow-500/20 text-yellow-300' : 'opacity-80 hover:opacity-100'
                } ${isHighlightMode ? 'hover:bg-white/5 rounded px-1' : ''}`}
              >
                {line}
              </div>
            ))
          )}
          {isLive && <span className="inline-block w-2 h-4 bg-green-400 animate-pulse ml-0.5" />}
        </div>

        {/* Session Ended Overlay */}
        {!isLive && sessionEnded && (
          <div className="absolute inset-0 z-40 bg-void-black/90 backdrop-blur-sm flex items-center justify-center">
            <div className="p-8 bg-coal rounded-2xl border border-iron text-center max-w-xs mx-4">
              <div className="text-ash-gray text-[11px] uppercase tracking-widest mb-2">Stream ended</div>
              <h2 className="text-2xl font-bold mb-4">Session Over</h2>
              <div className="flex items-center justify-center gap-6 text-sm">
                <div>
                  <div className="text-ash-gray text-[10px] uppercase mb-1">Duration</div>
                  <div className="font-mono text-lg">{formatDuration(sessionEnded.duration)}</div>
                </div>
                <div className="w-px h-8 bg-iron" />
                <div>
                  <div className="text-ash-gray text-[10px] uppercase mb-1">Peak Viewers</div>
                  <div className="font-mono text-lg">{sessionEnded.peakViewers}</div>
                </div>
              </div>
              <button
                onClick={handleRewindOpen}
                className="mt-5 flex items-center gap-2 px-4 py-2 bg-iron rounded-lg text-xs font-medium hover:bg-white/10 transition-colors mx-auto"
              >
                <RotateCcw size={12} /> View History
              </button>
            </div>
          </div>
        )}

        {/* Edge peek tab - shows when pill is swiped to edge */}
        {isEdged && (
          <button
            onClick={pullOutFromEdge}
            className={`absolute top-1/2 -translate-y-1/2 z-50 bg-coal border border-iron rounded-full w-6 h-16 flex items-center justify-center ${
              isEdged === 'left' ? 'left-0 rounded-l-none border-l-0' : 'right-0 rounded-r-none border-r-0'
            }`}
          >
            <div className="w-1 h-8 bg-ash-gray/50 rounded-full" />
          </button>
        )}

        {/* Floating Draggable Pill */}
        {pillVisible && (
          <div
            ref={pillRef}
            style={{
              position: 'absolute',
              bottom: pillPos.y === 0 ? '2rem' : 'auto',
              right: pillPos.x === 0 ? '1.5rem' : 'auto',
              top: pillPos.y !== 0 ? pillPos.y : 'auto',
              left: pillPos.x !== 0 ? pillPos.x : 'auto',
              touchAction: 'none',
              zIndex: 50,
            }}
            onMouseDown={handlePillDragStart}
            onTouchStart={handlePillDragStart}
          >
            <div className="flex items-center bg-coal border border-iron rounded-full p-1.5 shadow-2xl cursor-grab active:cursor-grabbing gap-0.5">

              {/* Highlight */}
              <button
                onClick={() => setIsHighlightMode(!isHighlightMode)}
                className={`p-2.5 rounded-full transition-colors ${isHighlightMode ? 'bg-yellow-500/20' : 'hover:bg-iron'}`}
                title="Highlight"
              >
                <Highlighter size={18} className={isHighlightMode ? 'text-yellow-400' : 'text-ash-gray'} />
              </button>

              {/* Rewind */}
              <button
                onClick={handleRewindOpen}
                className="p-2.5 rounded-full hover:bg-iron transition-colors"
                title="Rewind"
              >
                <RotateCcw size={18} className="text-ash-gray" />
              </button>

              {/* Copy last cmd */}
              <button
                onClick={copyLastCommand}
                className="p-2.5 rounded-full hover:bg-iron transition-colors"
                title="Copy last command"
              >
                <Copy size={18} className={copied ? 'text-green-400' : 'text-ash-gray'} />
              </button>

              {/* Fullscreen */}
              <button
                onClick={toggleFullscreen}
                className="p-2.5 rounded-full hover:bg-iron transition-colors"
                title="Fullscreen"
              >
                <Maximize2 size={18} className="text-ash-gray" />
              </button>

            </div>
          </div>
        )}

        {/* Rewind Panel */}
        <AnimatePresence>
          {isRewindOpen && (
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="absolute inset-x-0 bottom-0 top-1/4 z-50 bg-coal border-t border-iron flex flex-col"
            >
              <div className="h-12 px-4 flex items-center justify-between border-b border-iron shrink-0">
                <div className="flex items-center gap-2">
                  <RotateCcw size={14} className="text-ash-gray" />
                  <span className="text-sm font-bold">Session History</span>
                  <span className="text-xs text-ash-gray">Last 5 min</span>
                </div>
                <div className="flex items-center gap-2">
                  {isLive && (
                    <button
                      onClick={() => setIsRewindOpen(false)}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-canvas-white text-void-black text-xs font-bold rounded-lg"
                    >
                      <Play size={10} fill="currentColor" /> LIVE
                    </button>
                  )}
                  <button onClick={() => setIsRewindOpen(false)} className="p-1.5 hover:bg-iron rounded-full">
                    <X size={16} className="text-ash-gray" />
                  </button>
                </div>
              </div>
              <div className="flex-1 p-4 overflow-y-auto font-mono text-xs leading-relaxed">
                {rewindLines.length === 0 ? (
                  <div className="text-ash-gray/50">No history yet.</div>
                ) : (
                  rewindLines.map((line, i) => (
                    <div key={i} className="flex gap-4 py-0.5 hover:bg-white/5 rounded px-1">
                      <span className="text-ash-gray/50 shrink-0 w-16 text-[10px]">
                        {new Date(line.time).toLocaleTimeString()}
                      </span>
                      <span className="text-green-400/80 whitespace-pre-wrap break-all">{line.data}</span>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
