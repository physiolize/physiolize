// محتوى الدليل بيتحمّل مرة واحدة، وقت ما حد يحتاجه.
import { useCallback, useEffect, useState } from 'react';

let content = null;
export const loadGuide = () => (content ? Promise.resolve(content) : import('./index.js').then((m) => { content = m; return m; }));
/** on = false: الشيت مقفول ومش محتاج الدليل */
export function useGuide(on = true) {
  const [state, setState] = useState({ guide: content, failed: false }); const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    if (content) { setState({ guide: content, failed: false }); return undefined; }
    let live = true; setState({ guide: null, failed: false });
    loadGuide().then((m) => live && setState({ guide: m, failed: false })).catch(() => live && setState({ guide: null, failed: true }));
    return () => { live = false; };
  }, [turn, on]);
  return { ...state, retry: useCallback(() => setTurn((n) => n + 1), []) };
}
