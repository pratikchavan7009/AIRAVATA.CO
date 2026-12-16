import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';

interface ModalPortalProps {
  children: React.ReactNode;
  onClose?: () => void;
  closeOnEscape?: boolean;
}

/**
 * Portals modals, lightboxes, drawers, and PDF viewers directly to document.body
 * so they escape any module/page stacking context (such as z-10 wrappers)
 * and always layer cleanly above the sticky top header (z-30) and site bar (z-20).
 */
export const ModalPortal: React.FC<ModalPortalProps> = ({
  children,
  onClose,
  closeOnEscape = true,
}) => {
  useEffect(() => {
    if (!onClose || !closeOnEscape || typeof window === 'undefined') return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, closeOnEscape]);

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(children, document.body);
};
