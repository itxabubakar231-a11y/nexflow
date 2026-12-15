import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';

export function Dialog({
  title,
  children,
  onClose,
  variant = '',
  heading = true,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  variant?: string;
  heading?: boolean;
}) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-initial]')?.focus();
    return () => dialog.close();
  }, []);
  return (
    <motion.dialog
      exit={
        variant === 'rail-dialog' && !reduced
          ? { opacity: 0, x: 32, transition: { duration: 0.16, ease: 'easeIn' } }
          : undefined
      }
      ref={ref}
      aria-label={title}
      className={'nf-dialog ' + variant}
      onCancel={(event) => {
        event.stopPropagation();
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-inner">
        {heading && (
          <div className="nf-between dialog-heading">
            <h2>{title}</h2>
            <button className="nf-icon" aria-label="Close dialog" onClick={onClose}>
              <X />
            </button>
          </div>
        )}
        {children}
      </div>
    </motion.dialog>
  );
}
