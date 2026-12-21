import { useState } from 'react';
import type { ReactNode } from 'react';
import { Check, Download, ExternalLink, FileText } from 'lucide-react';
import { Modal } from '../ui/Modal';
import type { CandidateLog } from './CandidateOnboardingForm';

interface CandidateProfileViewProps {
  candidate: CandidateLog | null;
  open: boolean;
  onClose: () => void;
}

interface Stage {
  key: string;
  label: string;
  reached: boolean;
  date: string | null;
}

const resolveMediaUrl = (url: string | null | undefined): string | null => {
  if (!url) return null;
  if (url.startsWith('data:') || url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  return url.startsWith('/') ? url : `/${url}`;
};

const formatLabel = (value: string | null | undefined) => {
  if (!value) return '-';
  return value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
};

const formatDate = (value: string | null | undefined) => {
  if (!value) return '-';
  return new Date(value).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

const Row: React.FC<{ label: string; children: ReactNode }> = ({ label, children }) => (
  <div className="flex items-start gap-6 py-3">
    <dt className="w-32 shrink-0 pt-px text-[13px] leading-snug text-[#8496AD]">{label}</dt>
    <dd className="min-w-0 flex-1 break-words text-[14px] font-medium leading-relaxed text-[#0B1F3A]">
      {children}
    </dd>
  </div>
);

export const CandidateProfileView: React.FC<CandidateProfileViewProps> = ({
  candidate,
  open,
  onClose,
}) => {
  const [imageError, setImageError] = useState(false);

  if (!candidate) return null;

  const fullName = [candidate.first_name, candidate.last_name].filter(Boolean).join(' ');
  const photoSrc = !imageError ? resolveMediaUrl(candidate.candidate_photo) : null;
  const initial = (candidate.first_name?.[0] || candidate.candidate_email?.[0] || '?').toUpperCase();
  const fileName = `${candidate.first_name || 'Candidate'}_Resume.pdf`;
  const resumeUrl = resolveMediaUrl(candidate.resume);
  const loggedBy = candidate.employee_name || 'a team member';
  const createdLabel = formatDate(candidate.created_at);
  const hasPersonal = Boolean(
    candidate.fathers_name ||
      candidate.dob ||
      candidate.contact_number ||
      candidate.aadhar ||
      candidate.address ||
      candidate.city ||
      candidate.pincode ||
      candidate.county
  );

  const stages: Stage[] = [
    { key: 'invited', label: 'Invite sent', reached: true, date: candidate.created_at },
    { key: 'registered', label: 'Registered', reached: !!candidate.registration_completed, date: null },
    {
      key: 'test',
      label: 'Test link',
      reached: !!(candidate.test_mail_sent_status || candidate.test_link_sent_at || candidate.test_token),
      date: candidate.test_link_sent_at,
    },
    { key: 'completed', label: 'Completed', reached: !!candidate.test_completion_at, date: candidate.test_completion_at },
  ];
  const current = stages.findIndex((s) => !s.reached);

  return (
    <Modal open={open} onClose={onClose} title="Candidate profile" variant="fullscreen" noPadding>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#EEF3F9]">
        <div className="mx-auto w-full max-w-[1080px] bg-white shadow-[0_16px_48px_-28px_rgba(8,24,46,0.35)]">
          {/* ------------------------------ Identity ------------------------------ */}
          <header className="px-5 pb-6 pt-8 sm:px-10 sm:pt-10">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-center gap-5">
                {photoSrc ? (
                  <img
                    src={photoSrc}
                    alt={fullName || candidate.candidate_email}
                    onError={() => setImageError(true)}
                    className="h-16 w-16 shrink-0 rounded-full border border-[#DDE5EF] bg-[#F0F5FB] object-cover sm:h-20 sm:w-20"
                  />
                ) : (
                  <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full border border-[#DDE5EF] bg-[#EAF1FF] font-heading text-xl font-bold text-[#0B1F3A] sm:h-20 sm:w-20">
                    {initial}
                  </span>
                )}
                <div className="min-w-0">
                  <h1 className="font-heading text-[28px] font-bold leading-tight tracking-tight text-[#08182E] sm:text-[36px]">
                    {fullName || 'Candidate'}
                  </h1>
                  <div className="mt-2 flex items-center gap-1.5 text-[13px] font-semibold">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        candidate.registration_completed ? 'bg-[#0E8F62]' : 'bg-[#B4700A]'
                      }`}
                      aria-hidden="true"
                    />
                    <span className={candidate.registration_completed ? 'text-[#0B7A54]' : 'text-[#8A5606]'}>
                      {candidate.registration_completed ? 'Registered' : 'Pending registration'}
                    </span>
                  </div>
                  <p className="mt-1.5 truncate text-sm text-[#5B6E89]">{candidate.candidate_email}</p>
                  {candidate.contact_number && (
                    <p className="text-sm tabular-nums text-[#5B6E89]">{candidate.contact_number}</p>
                  )}
                </div>
              </div>

              <dl className="shrink-0 divide-y divide-[#E4EBF5] border-y border-[#E4EBF5] text-sm sm:w-56 sm:text-right">
                <div className="flex justify-between gap-6 py-1.5 sm:flex-row-reverse">
                  <dt className="text-[#8496AD]">CID</dt>
                  <dd className="font-heading font-bold text-[#0B1F3A]">
                    <span className="mono text-[13px] tabular-nums">#{String(candidate.cid).padStart(4, '0')}</span>
                  </dd>
                </div>
                <div className="flex justify-between gap-6 py-1.5 sm:flex-row-reverse">
                  <dt className="text-[#8496AD]">Logged by</dt>
                  <dd className="min-w-0 truncate pl-4 text-[#0B1F3A]">{loggedBy}</dd>
                </div>
                <div className="flex justify-between gap-6 py-1.5 sm:flex-row-reverse">
                  <dt className="text-[#8496AD]">Entered</dt>
                  <dd className="mono text-[13px] tabular-nums text-[#0B1F3A]">{createdLabel}</dd>
                </div>
              </dl>
            </div>
          </header>

          {/* ------------------------------ Pipeline ------------------------------ */}
          <section className="border-y border-[#DDE5EF] bg-[#F7FAFF] px-5 py-6 sm:px-10">
            <ol className="grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-4">
              {stages.map((stage, index) => {
                const isReached = stage.reached;
                const isCurrent = !isReached && index === current;
                return (
                  <li key={stage.key} className="flex min-w-0 flex-col">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={
                          isReached
                            ? 'grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#0E8F62] text-white'
                            : isCurrent
                              ? 'grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-[#0F44D8] bg-white text-[#0F44D8]'
                              : 'grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[#D6E0EC] bg-white text-[#9AA8BB]'
                        }
                      >
                        {isReached ? (
                          <Check size={15} strokeWidth={3} />
                        ) : (
                          <span className="text-sm font-bold">{index + 1}</span>
                        )}
                      </span>
                      {index < stages.length - 1 && (
                        <span
                          className={`h-[2px] flex-1 rounded-full ${
                            isReached ? 'bg-[#0E8F62]/30' : 'bg-[#D6E0EC]'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <p
                      className={`mt-3 text-[13px] ${
                        isReached || isCurrent ? 'font-semibold text-[#0B1F3A]' : 'text-[#9AA8BB]'
                      }`}
                    >
                      {stage.label}
                    </p>
                    {isReached && stage.date && (
                      <p className="mt-0.5 text-[11px] tabular-nums text-[#8496AD]">{formatDate(stage.date)}</p>
                    )}
                    {isCurrent && (
                      <p className="mt-0.5 text-[11px] font-semibold text-[#B4700A]">In progress</p>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>

          {/* ------------------------------ Record ------------------------------ */}
          <div className="px-5 py-8 sm:px-10 sm:py-10">
            <div className="grid grid-cols-1 items-start gap-x-12 gap-y-10 lg:grid-cols-2">
              {/* Personal details */}
              <section>
                <h2 className="font-heading text-[15px] font-semibold tracking-tight text-[#0B1F3A]">
                  Personal details
                </h2>
                {hasPersonal ? (
                  <dl className="mt-3 divide-y divide-[#E4EBF5] border-y border-[#E4EBF5]">
                    <Row label="Parent or guardian">{candidate.fathers_name || '—'}</Row>
                    <Row label="Date of birth">
                      <span className="tabular-nums">{formatDate(candidate.dob)}</span>
                    </Row>
                    <Row label="Contact number">
                      <span className="tabular-nums">{candidate.contact_number || '—'}</span>
                    </Row>
                    <Row label="Aadhar number">
                      <span className="mono tabular-nums">{candidate.aadhar || '—'}</span>
                    </Row>
                    <Row label="Address">{candidate.address || '—'}</Row>
                    <Row label="Location">
                      <div className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
                        {[
                          ['City', candidate.city],
                          ['Pincode', candidate.pincode],
                          ['County', candidate.county],
                        ].map(([label, value]) => (
                          <div key={label} className="min-w-0">
                            <div className="text-[11.5px] text-[#8496AD]">{label}</div>
                            <div className="mt-0.5 truncate text-[14px] font-medium text-[#0B1F3A]">
                              {value || '—'}
                            </div>
                          </div>
                        ))}
                      </div>
                    </Row>
                  </dl>
                ) : (
                  <p className="mt-3 rounded-lg border border-dashed border-[#C7D3E3] bg-[#F7FAFD] px-4 py-5 text-[13px] leading-relaxed text-[#5B6E89]">
                    No profile details yet. They appear here once the candidate completes registration.
                  </p>
                )}
              </section>

              {/* Registration */}
              <section>
                <h2 className="font-heading text-[15px] font-semibold tracking-tight text-[#0B1F3A]">
                  Registration
                </h2>
                <dl className="mt-3 divide-y divide-[#E4EBF5] border-y border-[#E4EBF5]">
                  <Row label="Right to work">
                    {candidate.right_to_work === true ? (
                      <span className="inline-flex items-center gap-1.5 text-[#0B7A54]">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0E8F62]" aria-hidden="true" />
                        Granted
                      </span>
                    ) : candidate.right_to_work === false ? (
                      <span className="inline-flex items-center gap-1.5 text-[#B31F36]">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#D02942]" aria-hidden="true" />
                        Not granted
                      </span>
                    ) : (
                      <span className="text-[#8496AD]">Not provided</span>
                    )}
                  </Row>
                  <Row label="Application source">{formatLabel(candidate.source)}</Row>
                  <Row label="Programme">
                    <span className="capitalize">{formatLabel(candidate.programme)}</span>
                  </Row>
                  <Row label="Project">
                    <span className="capitalize">{formatLabel(candidate.project)}</span>
                  </Row>
                </dl>

                {/* Resume attachment */}
                <h3 className="mt-6 font-heading text-[15px] font-semibold tracking-tight text-[#0B1F3A]">
                  Resume
                </h3>
                {resumeUrl ? (
                  <div className="mt-2.5 flex flex-col gap-3 rounded-lg border border-[#DDE5EF] bg-[#F9FBFE] p-3 sm:flex-row sm:items-center">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-[#DDE5EF] bg-white text-[#0B1F3A]">
                      <FileText size={16} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-[#0B1F3A]">{fileName}</p>
                      <p className="text-[11px] text-[#5B6E89]">PDF attachment</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <a
                        href={resumeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-primary !py-1.5 !px-3 !text-xs"
                      >
                        <ExternalLink size={13} />
                        Open
                      </a>
                      <a
                        href={resumeUrl}
                        download={fileName}
                        className="btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#DDE5EF] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] transition-colors hover:bg-[#F4F8FC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B5CFF]"
                      >
                        <Download size={13} />
                        Download
                      </a>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2.5 text-[13px] text-[#8496AD]">
                    No resume uploaded yet. It will appear here once the candidate adds one.
                  </p>
                )}
              </section>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};