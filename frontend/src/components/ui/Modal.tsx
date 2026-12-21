import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, X } from 'lucide-react';
import type { ReactNode } from 'react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  maxWidth?: string;
  maxHeight?: string;
  noPadding?: boolean;
  /**
   * 'dialog'   — centered card over a dimmed backdrop (default).
   * 'fullscreen' — fills the viewport as a page, with a Back button instead of
   *                a close cross, no backdrop and no corner radius.
   */
  variant?: 'dialog' | 'fullscreen';
}

const EASE_SPRING = [0.34, 1.3, 0.64, 1] as const;

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  children,
  maxWidth = 'max-w-lg',
  maxHeight = 'max-h-[85vh]',
  noPadding = false,
  variant = 'dialog',
}) => {
  const isFullscreen = variant === 'fullscreen';

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);

    const scrollContainers = Array.from(
      document.querySelectorAll<HTMLElement>('main, #root, body')
    );
    const prevOverflows = scrollContainers.map((el) => ({
      el,
      overflow: el.style.overflow,
    }));
    scrollContainers.forEach((el) => {
      el.style.overflow = 'hidden';
    });

    return () => {
      window.removeEventListener('keydown', handler);
      prevOverflows.forEach(({ el, overflow }) => {
        el.style.overflow = overflow;
      });
    };
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className={`fixed z-[60] overscroll-contain ${
            isFullscreen
              ? 'inset-0 lg:left-64 overflow-hidden bg-white'
              : 'inset-0 flex items-center justify-center p-4 sm:p-6'
          }`}
          onWheel={(e) => e.stopPropagation()}
        >
          {!isFullscreen && (
            <motion.div
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              onClick={onClose}
            />
          )}
          <motion.div
            // Fullscreen uses grid rows instead of a flex column: `auto` for the
            // header and `minmax(0, 1fr)` for the body gives the body a definite
            // height that content can't push past, which is what lets the panes
            // inside it scroll. A flex item here would still grow to its content
            // via min-height:auto and spill out of the viewport instead.
            className={
              isFullscreen
                ? 'relative grid h-full w-full grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-white overscroll-contain'
                : `relative bg-white w-full ${maxWidth} ${maxHeight} rounded-xl shadow-[var(--shadow-3)] border border-[#E5E9F0] overflow-hidden flex flex-col overscroll-contain`
            }
            role={isFullscreen ? undefined : 'dialog'}
            aria-modal={isFullscreen ? undefined : true}
            aria-label={title}
            initial={isFullscreen ? { opacity: 0, y: 10 } : { opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={isFullscreen ? { opacity: 0, y: 10 } : { opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.24, ease: EASE_SPRING }}
          >
            <div
              className={`flex items-center gap-3 border-b border-[#E5E9F0] shrink-0 bg-white ${
                isFullscreen
                  ? 'px-4 py-3.5 sm:px-6'
                  : 'justify-between gap-4 px-6 py-4'
              }`}
            >
              {isFullscreen && (
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-secondary !px-2.5 !py-1.5 !text-xs shrink-0"
                  aria-label="Go back"
                >
                  <ArrowLeft size={14} />
                  <span>Back</span>
                </button>
              )}
              <h2 className="font-semibold text-[#0B1F3A] text-base sm:text-lg font-heading truncate">{title}</h2>
              {!isFullscreen && (
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-press -mr-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              )}
            </div>
            <motion.div
              className={`flex-1 min-h-0 overscroll-contain ${noPadding ? 'overflow-hidden flex flex-col' : 'p-6 overflow-y-auto'}`}
              initial="hidden"
              animate="show"
              exit="exit"
              variants={{
                hidden: {},
                show: { transition: { staggerChildren: 0.045 } },
                exit: { transition: { staggerChildren: 0, staggerDirection: -1 } },
              }}
            >
              <motion.div
                // flex-1 rather than h-full: a percentage height here only
                // resolves if every ancestor height is definite, and views that
                // fill the dialog need a scrollable child to work reliably.
                className={noPadding ? 'flex-1 min-h-0 flex flex-col' : undefined}
                variants={{
                  hidden: { opacity: 0, y: 10 },
                  show: { opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE_SPRING } },
                  exit: { opacity: 1 },
                }}
              >
                {children}
              </motion.div>
            </motion.div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
