/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useRef, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Play, 
  Trash2, 
  RotateCcw, 
  Music, 
  Volume2, 
  CheckCircle2, 
  AlertCircle,
  X
} from 'lucide-react';

// --- Types ---

type NoteType = 'quarter' | 'quarter_rest' | 'eighth' | 'eighth_rest' | 'sixteenth';

interface NoteInfo {
  type: NoteType;
  icon: string;
  name: string;
  beats: number;
  isRest: boolean;
}

interface RhythmItem extends NoteInfo {
  id: string;
}

const NOTE_PALETTE: (NoteInfo & { color: string })[] = [
  { type: 'quarter', icon: '♩', name: '4분음표', beats: 1, isRest: false, color: 'indigo' },
  { type: 'quarter_rest', icon: '𝄽', name: '4분쉼표', beats: 1, isRest: true, color: 'rose' },
  { type: 'eighth', icon: '♪', name: '8분음표', beats: 0.5, isRest: false, color: 'emerald' },
  { type: 'eighth_rest', icon: '𝄾', name: '8분쉼표', beats: 0.5, isRest: true, color: 'amber' },
  { type: 'sixteenth', icon: '𝅘𝅥𝅯', name: '16분음표', beats: 0.25, isRest: false, color: 'violet' },
];

// --- Audio Engine ---

class RhythmAudioEngine {
  private audioCtx: AudioContext | null = null;
  private nextNoteTime: number = 0;
  private timerId: number | null = null;

  init() {
    if (!this.audioCtx) {
      this.audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
  }

  playTick(time: number, isRest: boolean, durationInSeconds: number) {
    if (!this.audioCtx) return;
    
    if (isRest) return; // Don't play sound for rests

    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, time); // A4
    
    gain.gain.setValueAtTime(0.3, time);
    gain.gain.exponentialRampToValueAtTime(0.01, time + 0.1);

    osc.connect(gain);
    gain.connect(this.audioCtx.destination);

    osc.start(time);
    osc.stop(time + 0.15);
  }

  stop() {
    if (this.timerId) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  playSequence(sequence: RhythmItem[], bpm: number, onComplete: () => void, onNoteChange: (id: string | null) => void) {
    this.init();
    if (!this.audioCtx) return;

    this.stop();

    const secondsPerBeat = 60 / bpm;
    let currentTime = this.audioCtx.currentTime + 0.1;

    sequence.forEach((note, index) => {
      // Highlight note
      const startTime = currentTime;
      const duration = note.beats * secondsPerBeat;

      // Schedule sound
      this.playTick(startTime, note.isRest, duration);

      // Schedule visual update
      setTimeout(() => {
        onNoteChange(note.id);
      }, (startTime - this.audioCtx!.currentTime) * 1000);

      currentTime += duration;
    });

    // End playback
    setTimeout(() => {
      onNoteChange(null);
      onComplete();
    }, (currentTime - this.audioCtx.currentTime) * 1000);
  }

  playSystemSound(isSuccess: boolean) {
    this.init();
    if (!this.audioCtx) return;

    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.connect(gain);
    gain.connect(this.audioCtx.destination);

    if (isSuccess) {
      osc.frequency.setValueAtTime(523.25, this.audioCtx.currentTime); // C5
      osc.frequency.exponentialRampToValueAtTime(659.25, this.audioCtx.currentTime + 0.1); // E5
      osc.frequency.exponentialRampToValueAtTime(783.99, this.audioCtx.currentTime + 0.2); // G5
      gain.gain.setValueAtTime(0.2, this.audioCtx.currentTime);
      gain.gain.linearRampToValueAtTime(0, this.audioCtx.currentTime + 0.4);
      osc.start();
      osc.stop(this.audioCtx.currentTime + 0.4);
    } else {
      osc.frequency.setValueAtTime(220, this.audioCtx.currentTime); // A3
      osc.frequency.linearRampToValueAtTime(110, this.audioCtx.currentTime + 0.2); // A2
      gain.gain.setValueAtTime(0.2, this.audioCtx.currentTime);
      gain.gain.linearRampToValueAtTime(0, this.audioCtx.currentTime + 0.3);
      osc.start();
      osc.stop(this.audioCtx.currentTime + 0.3);
    }
  }
}

const audioEngine = new RhythmAudioEngine();

// --- Main Components ---

export default function App() {
  const [bpm, setBpm] = useState(88);
  const [rhythm, setRhythm] = useState<RhythmItem[]>([]);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error' | null, text: string }>({ type: null, text: '' });

  const totalBeats = useMemo(() => {
    return rhythm.reduce((acc, item) => acc + item.beats, 0);
  }, [rhythm]);

  const addNote = (noteInfo: NoteInfo) => {
    if (totalBeats + noteInfo.beats > 4.1) { // Floating point leeway
      setStatusMessage({ type: 'error', text: '4박자를 초과할 수 없습니다!' });
      audioEngine.playSystemSound(false);
      return;
    }
    
    const newNote: RhythmItem = {
      ...noteInfo,
      id: Math.random().toString(36).substr(2, 9)
    };
    setRhythm(prev => [...prev, newNote]);
    setStatusMessage({ type: null, text: '' });
  };

  const removeNote = (id: string) => {
    setRhythm(prev => prev.filter(item => item.id !== id));
  };

  const clearRhythm = () => {
    setRhythm([]);
    setStatusMessage({ type: null, text: '' });
  };

  const handlePlay = () => {
    if (rhythm.length === 0) return;
    
    if (Math.abs(totalBeats - 4) > 0.01) {
      setStatusMessage({ type: 'error', text: '정확히 4박자를 채워야 합니다! (현재: ' + totalBeats + '박자)' });
      audioEngine.playSystemSound(false);
      return;
    }

    setIsPlaying(true);
    setStatusMessage({ type: 'success', text: '정확합니다! 리듬을 재생합니다.' });
    audioEngine.playSystemSound(true);

    audioEngine.playSequence(
      rhythm, 
      bpm, 
      () => setIsPlaying(false),
      (id) => setActiveNoteId(id)
    );
  };

  return (
    <div className="min-h-screen bg-sky-50 text-slate-900 font-sans p-6 md:p-8 flex flex-col overflow-x-hidden">
      <div className="w-full max-w-5xl mx-auto flex-grow flex flex-col space-y-8">
        
        {/* Header Section */}
        <header className="flex flex-col md:flex-row items-center justify-between bg-white p-6 rounded-3xl shadow-sm border-2 border-sky-100 gap-6">
          <div className="flex items-center gap-4">
            <motion.div 
              initial={{ scale: 0.8, rotate: -10 }}
              animate={{ scale: 1, rotate: 0 }}
              className="w-16 h-16 bg-blue-500 rounded-2xl flex items-center justify-center text-white text-3xl font-bold shadow-lg shadow-blue-200"
            >
              🎼
            </motion.div>
            <div>
              <h1 className="text-3xl font-black text-blue-900 tracking-tight">4/4박자 리듬 마스터</h1>
              <p className="text-blue-600 font-medium italic">정확히 4박자를 채워 완벽한 리듬을 완성하세요!</p>
            </div>
          </div>
          <div className="flex flex-col items-center md:items-end">
            <span className="text-[10px] font-bold text-sky-400 uppercase tracking-widest mb-1">현재 상태</span>
            <div className={`px-4 py-1 rounded-full font-black text-sm uppercase ${
              totalBeats === 4 ? 'bg-green-500 text-white' : 'bg-yellow-400 text-yellow-900'
            }`}>
              {totalBeats === 4 ? '완벽한 리듬!' : '박자 구성 중'}
            </div>
          </div>
        </header>

        {/* Palette Section */}
        <section className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
          {NOTE_PALETTE.map((note) => (
            <motion.button
              key={note.type}
              whileHover={{ y: -4 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => addNote(note)}
              className={`bg-white p-5 rounded-3xl shadow-md border-b-8 flex flex-col items-center transition-all cursor-pointer group border-${note.color}-100 hover:border-${note.color}-200`}
            >
              <div className="text-5xl mb-2 group-hover:scale-110 transition-transform">{note.icon}</div>
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-tight">{note.name}</span>
              <span className={`text-lg font-black text-${note.color}-600`}>{note.beats === 1 ? '1' : note.beats}박자</span>
            </motion.button>
          ))}
        </section>

        {/* Workspace Area */}
        <section className="flex-grow flex flex-col bg-white rounded-3xl shadow-inner border-4 border-dashed border-sky-100 p-8 relative min-h-[300px]">
          <div className="flex flex-col sm:flex-row justify-between items-center mb-8 gap-4">
            <h2 className="text-xl font-bold text-blue-900">나의 마디 (Measure)</h2>
            <div className="flex items-center gap-4">
              <span className="text-blue-400 font-bold uppercase text-[10px] tracking-widest">박자 게이지</span>
              <div className="w-48 h-4 bg-sky-100 rounded-full overflow-hidden">
                <motion.div 
                  initial={{ width: 0 }}
                  animate={{ width: `${(totalBeats / 4) * 100}%` }}
                  className={`h-full rounded-full shadow-[0_0_10px_rgba(59,130,246,0.3)] ${
                    totalBeats === 4 ? 'bg-green-500' : 'bg-blue-500'
                  }`}
                />
              </div>
              <span className={`text-lg font-black ${totalBeats === 4 ? 'text-green-600' : 'text-blue-700'}`}>
                {totalBeats} / 4.0
              </span>
            </div>
          </div>

          <AnimatePresence mode="wait">
            {statusMessage.type && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className={`absolute top-20 left-1/2 -translate-x-1/2 z-20 px-6 py-2 rounded-full text-sm font-bold shadow-lg flex items-center gap-2 border-2 ${
                  statusMessage.type === 'success' 
                  ? 'bg-green-500 text-white border-green-400' 
                  : 'bg-rose-500 text-white border-rose-400'
                }`}
              >
                {statusMessage.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                {statusMessage.text}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="relative flex-grow flex items-center justify-center py-12">
             {/* Music Staff Background */}
            <div className="absolute inset-0 flex flex-col justify-center gap-4 px-4 opacity-[0.08] pointer-events-none">
              {[1, 2, 3, 4, 5].map(i => (
                <div key={i} className="h-[2px] bg-black w-full" />
              ))}
            </div>

            <div className="relative z-10 flex items-center flex-wrap justify-center gap-4 w-full px-12">
              <div className="text-7xl font-serif font-black mr-6 select-none text-slate-800">𝄞</div>
              
              <AnimatePresence>
                {rhythm.length === 0 ? (
                  <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="flex flex-col items-center gap-2"
                  >
                    <div className="w-20 h-28 border-2 border-dashed border-sky-200 rounded-2xl bg-sky-50/50" />
                    <span className="text-sky-300 font-medium text-sm">리듬을 구성하세요</span>
                  </motion.div>
                ) : (
                  rhythm.map((item) => (
                    <motion.div
                      key={item.id}
                      layoutId={item.id}
                      initial={{ scale: 0.5, opacity: 0 }}
                      animate={{ 
                        scale: 1, 
                        opacity: 1,
                        backgroundColor: activeNoteId === item.id ? '#eff6ff' : '#ffffff',
                        borderColor: activeNoteId === item.id ? '#3b82f6' : '#e2e8f0',
                        y: activeNoteId === item.id ? -10 : 0
                      }}
                      exit={{ scale: 0.5, opacity: 0 }}
                      className="relative w-24 h-32 bg-white border-2 rounded-2xl flex flex-col items-center justify-center shadow-lg group"
                    >
                      <span className="text-6xl">{item.icon}</span>
                      <span className="text-[10px] absolute bottom-2 font-black text-blue-300 uppercase">{item.beats} BEAT</span>
                      
                      <button
                        onClick={() => removeNote(item.id)}
                        className="absolute -top-2 -right-2 w-7 h-7 bg-rose-500 text-white rounded-full flex items-center justify-center shadow-md opacity-0 group-hover:opacity-100 transition-all hover:scale-110"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </motion.div>
                  ))
                )}
              </AnimatePresence>
            </div>
          </div>
        </section>

        {/* Bottom Controls / Footer */}
        <footer className="flex flex-col md:flex-row items-center justify-between bg-blue-900 p-6 rounded-3xl text-white shadow-xl mt-auto">
          <div className="flex flex-col md:flex-row items-center gap-8 w-full md:w-auto mb-6 md:mb-0">
            <div className="flex flex-col w-full md:w-48">
              <label className="text-[10px] font-bold text-blue-300 uppercase mb-2 tracking-widest">박자 템포 (BPM)</label>
              <div className="flex items-center gap-4">
                <input 
                  type="range" 
                  min="60" 
                  max="160" 
                  value={bpm}
                  onChange={(e) => setBpm(parseInt(e.target.value))}
                  className="w-full accent-blue-400 cursor-pointer"
                />
                <span className="text-2xl font-black font-mono w-12 text-center text-blue-100">{bpm}</span>
              </div>
            </div>
            
            <div className="hidden md:block h-12 w-px bg-blue-700"></div>

            <div className="flex items-center gap-4">
              <div className="w-10 h-10 rounded-full border-2 border-blue-600 flex items-center justify-center text-blue-400 font-bold text-sm">
                4/4
              </div>
              <p className="text-xs text-blue-300 font-medium leading-relaxed">
                현재 한 마디에<br/>
                <strong className="text-white text-base">{totalBeats} 박자</strong>가 채워졌습니다.
              </p>
            </div>
          </div>
          
          <div className="flex gap-3 w-full md:w-auto">
            <button 
              onClick={clearRhythm}
              className="flex-1 md:flex-none px-8 py-3 bg-blue-700 hover:bg-blue-600 text-white font-bold rounded-2xl border-b-4 border-blue-950 transition-all active:border-b-0 active:translate-y-1"
            >
              <span className="flex items-center justify-center gap-2">↺ 비우기</span>
            </button>
            <button 
              onClick={handlePlay}
              disabled={isPlaying || rhythm.length === 0}
              className={`flex-1 md:flex-none px-12 py-3 font-black rounded-2xl border-b-4 flex items-center justify-center gap-2 transition-all ${
                isPlaying || rhythm.length === 0
                ? 'bg-blue-800 text-blue-600 border-blue-950 cursor-not-allowed border-b-0'
                : 'bg-yellow-400 hover:bg-yellow-300 text-yellow-900 border-yellow-600 active:border-b-0 active:translate-y-1'
              }`}
            >
              <span className="text-xl font-bold">▶</span> 재생하기
            </button>
          </div>
        </footer>
      </div>

      {/* Decorative background note */}
      <div className="fixed -z-10 -bottom-20 -left-20 text-[40rem] opacity-[0.02] text-blue-900 pointer-events-none select-none font-serif">
        𝄞
      </div>
    </div>
  );
}
