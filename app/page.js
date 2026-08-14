import Link from "next/link";
import { Gamepad2, Zap, Trophy, ShieldCheck } from "lucide-react";

export default function Home() {
  return (
    <main className="relative min-h-screen flex items-center justify-center bg-slate-950 text-white overflow-hidden px-4">
      {/* Background Media Image Overlay */}
      <div
        className="absolute inset-0 bg-cover bg-center opacity-30"
        style={{ backgroundImage: "url('/ai.png')" }}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/80 via-slate-950/60 to-slate-950" />

      <div className="relative max-w-2xl w-full p-8 sm:p-10 bg-slate-900/80 backdrop-blur-xl rounded-3xl border border-slate-800 shadow-2xl text-center space-y-6">
        
        {/* Game Mode Pill */}
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-400 text-xs font-bold uppercase tracking-wider">
          <Gamepad2 className="w-4 h-4 text-blue-400" /> AI Detection Challenge Mode
        </div>

        {/* Hero Title */}
        <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white leading-tight">
          AI vs Real: <span className="text-blue-400">Impersonation Challenge</span>
        </h1>

        <p className="text-slate-300 text-base sm:text-lg leading-relaxed max-w-xl mx-auto">
          Test your ability to spot AI-generated media! You will encounter 25 fast rounds of images, videos, and audio clips. Can you distinguish real content from AI impersonations?
        </p>

        {/* Highlights Grid */}
        <div className="grid grid-cols-3 gap-3 max-w-md mx-auto pt-2">
          <div className="p-3 rounded-2xl bg-slate-950/60 border border-slate-800 text-center">
            <Zap className="w-5 h-5 text-amber-400 mx-auto mb-1" />
            <p className="text-xs font-bold text-slate-200">25 Rounds</p>
            <p className="text-[10px] text-slate-400">Fast-Paced</p>
          </div>

          <div className="p-3 rounded-2xl bg-slate-950/60 border border-slate-800 text-center">
            <ShieldCheck className="w-5 h-5 text-blue-400 mx-auto mb-1" />
            <p className="text-xs font-bold text-slate-200">Anonymous</p>
            <p className="text-[10px] text-slate-400">Research Study</p>
          </div>

          <div className="p-3 rounded-2xl bg-slate-950/60 border border-slate-800 text-center">
            <Trophy className="w-5 h-5 text-emerald-400 mx-auto mb-1" />
            <p className="text-xs font-bold text-slate-200">Scorecard</p>
            <p className="text-[10px] text-slate-400">Instant Stats</p>
          </div>
        </div>

        {/* Action Button */}
        <div className="pt-4">
          <Link
            href="/instructions"
            className="inline-flex items-center justify-center gap-3 px-8 py-4 rounded-full bg-blue-600 hover:bg-blue-500 text-white font-bold text-base shadow-xl hover:shadow-blue-500/25 hover:scale-105 active:scale-95 transition-all duration-200 w-full sm:w-auto"
          >
            🚀 Start Challenge Game
          </Link>
        </div>

        <p className="text-xs text-slate-400 pt-2">
          Master's Research Study • University of Ibadan
        </p>
      </div>
    </main>
  );
}
