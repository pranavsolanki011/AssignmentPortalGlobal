import { Check, Loader2, Monitor, Play, ShieldCheck } from 'lucide-react';
import { LOGO_URL } from '../../utils';
import { DEFAULT_DURATION_MINUTES, DEFAULT_TOTAL_QUESTIONS, buildGuidelines } from './constants';
import type { TestConfig } from './types';

interface PreStartChecklistProps {
  isFullscreenSupported: boolean;
  quietChecked: boolean;
  rulesChecked: boolean;
  isPreparing: boolean;
  testConfig: TestConfig | null;
  configLoading: boolean;
  onToggleQuiet: (checked: boolean) => void;
  onToggleRules: (checked: boolean) => void;
  onStart: () => void;
}

export const PreStartChecklist: React.FC<PreStartChecklistProps> = ({
  isFullscreenSupported,
  quietChecked,
  rulesChecked,
  isPreparing,
  testConfig,
  configLoading,
  onToggleQuiet,
  onToggleRules,
  onStart,
}) => {
  const canStart = quietChecked && rulesChecked && !isPreparing && !configLoading;
  const totalMinutes = testConfig?.duration_minutes ?? DEFAULT_DURATION_MINUTES;
  const totalQuestions = testConfig?.total_questions ?? DEFAULT_TOTAL_QUESTIONS;
  const guidelines = buildGuidelines(totalMinutes);
  const pendingValue = '…';

  return (
    <div className="min-h-screen overflow-y-auto bg-[var(--canvas)] font-sans">
      <div className="min-h-screen flex items-start sm:items-center justify-center px-4 py-6 sm:py-10">
        <div className="relative bg-white max-w-2xl w-full rounded-xl shadow-[var(--shadow-2)] border border-[#E5E9F0] overflow-hidden animate-fade-up">
          <div className="bg-white border-b border-[#E5E9F0] px-6 sm:px-8 pt-6 pb-6 text-[#0B1F3A]">
            <div className="flex items-center gap-3 mb-5">
              <img src={LOGO_URL} alt="Highspring" className="h-8 w-8 object-contain shrink-0" />
              <div>
                <p className="font-heading text-sm font-semibold text-[#0B1F3A] leading-none">Highspring</p>
                <p className="text-xs text-slate-500 mt-1">Assessment Portal</p>
              </div>
            </div>
            <h1 className="font-heading text-xl sm:text-2xl font-semibold tracking-tight text-[#0B1F3A]">Ready to Begin?</h1>
            <p className="text-sm text-slate-500 mt-1.5 leading-relaxed max-w-xl">
              Review the guidelines below, confirm you&apos;re prepared, then start.
            </p>
            {(testConfig?.project_name || testConfig?.programme_name) && (
              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-semibold">
                {testConfig?.project_name && (
                  <span className="chip chip-blue">
                    Project: {testConfig.project_name}
                  </span>
                )}
                {testConfig?.programme_name && (
                  <span className="chip chip-grey">
                    Programme: {testConfig.programme_name}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="px-6 sm:px-8 py-6 space-y-6">
            {!isFullscreenSupported && (
              <div className="flex items-start gap-3 px-4 py-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800">
                <Monitor size={18} className="shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-sm">Desktop browser recommended</p>
                  <p className="text-amber-700 text-xs mt-0.5 leading-relaxed">
                    Your browser doesn&apos;t support fullscreen mode. For the best proctored experience,
                    please use Chrome, Firefox, or Edge on desktop.
                  </p>
                </div>
              </div>
            )}

            {/* What to expect */}
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-3">
                What to expect
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  {
                    label: 'Questions',
                    value: configLoading ? pendingValue : `${totalQuestions}`,
                  },
                  {
                    label: 'Time limit',
                    value: configLoading ? pendingValue : `${totalMinutes} min`,
                  },
                  { label: 'Navigation', value: 'Forward only' },
                  { label: 'Attempts', value: 'Single attempt' },
                ].map((item, i) => (
                  <div
                    key={item.label}
                    className="stagger-item rounded-lg bg-[#F8FAFC] border border-[#E5E9F0] px-3.5 py-3"
                    style={{ ['--stagger-i' as string]: i }}
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      {item.label}
                    </p>
                    <p className={`font-heading text-sm font-semibold text-[#0B1F3A] mt-1 tabular-nums ${configLoading ? 'animate-pulse text-slate-400' : ''}`}>
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Guideline cards */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                Proctoring guidelines
              </p>
              <div className="space-y-2.5">
                {guidelines.map((g, gi) => (
                  <div
                    key={g.title}
                    className="stagger-item flex items-start gap-3.5 rounded-xl border border-white/40 bg-white/30 backdrop-blur-md ring-1 ring-white/20 px-4 py-3.5 shadow-sm shadow-slate-900/5"
                    style={{ ['--stagger-i' as string]: gi }}
                  >
                    <span
                      className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border backdrop-blur-sm ${g.tone}`}
                    >
                      <g.icon size={18} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-base font-semibold text-slate-800 leading-tight">{g.title}</p>
                      <p className="text-sm text-slate-600 leading-relaxed mt-1">{g.body}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Confirmation checklist */}
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Before you start
              </p>
              {[
                {
                  id: 'chk-quiet',
                  checked: quietChecked,
                  onChange: onToggleQuiet,
                  label: "I'm in a quiet, distraction-free environment",
                },
                {
                  id: 'chk-rules',
                  checked: rulesChecked,
                  onChange: onToggleRules,
                  label: 'I understand the proctoring rules',
                },
              ].map((item) => (
                <label
                  key={item.id}
                  htmlFor={item.id}
                  className={`flex items-start gap-3.5 rounded-xl border px-4 py-3.5 cursor-pointer transition-colors backdrop-blur-md ring-1
                    ${item.checked
                      ? 'border-blue-200/70 bg-blue-50/50 ring-blue-100/40'
                      : 'border-white/40 bg-white/25 ring-white/20 hover:border-white/60 hover:bg-white/35'}`}
                >
                  <input
                    id={item.id}
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) => item.onChange(e.target.checked)}
                    className="sr-only"
                  />
                  <span
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors
                      ${item.checked
                        ? 'bg-blue-600 border-blue-600 text-white animate-pop-in'
                        : 'bg-white/70 border-slate-300 text-transparent'}`}
                    aria-hidden
                  >
                    <Check size={14} strokeWidth={3} />
                  </span>
                  <span className="text-base text-slate-700 leading-snug">{item.label}</span>
                </label>
              ))}
            </div>

            <button
              id="btn-begin-test"
              type="button"
              onClick={onStart}
              disabled={!canStart}
              aria-disabled={!canStart}
              className={`w-full flex items-center justify-center gap-2.5 py-3.5 rounded-xl font-semibold text-base transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 btn-press
                ${canStart
                  ? 'bg-blue-600/90 hover:bg-blue-700 text-white shadow-md shadow-blue-600/20 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-blue-600/25 cursor-pointer backdrop-blur-sm sweep-host'
                  : 'bg-white/30 text-slate-400 cursor-not-allowed shadow-none border border-white/40 backdrop-blur-sm'}`}
            >
              {isPreparing ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  Preparing your assessment…
                </>
              ) : (
                <>
                  <Play size={18} />
                  Start Assessment
                </>
              )}
            </button>

            <div className="flex justify-center pb-1">
              <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-50/70 backdrop-blur-sm border border-emerald-100/80 text-xs font-semibold text-emerald-700 shadow-sm">
                <ShieldCheck size={15} className="text-emerald-500" />
                Secure &amp; Proctored
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};