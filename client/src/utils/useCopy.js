// client/src/utils/useCopy.js
// A small hook for "copy to clipboard" buttons. It gives back the last result (to show in the page)
// and a copy function. The page and the popup each use it, so the copy code is written once.

import { useState } from 'react';

export default function useCopy() {
  const [notice, setNotice] = useState({ text: '', error: false });

  // label is what was copied, like "Prompt", so the message can say "Prompt copied."
  const copy = async (text, label) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('No clipboard');
      await navigator.clipboard.writeText(text);
      setNotice({ text: `${label} copied.`, error: false });
    } catch {
      setNotice({ text: 'Could not copy. Check the clipboard permission of the browser and try again.', error: true });
    }
  };

  return [notice, copy];
}