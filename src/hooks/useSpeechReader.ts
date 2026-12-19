import {useCallback, useEffect, useState} from 'react';

export function useSpeechReader() {
  const supported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined';

  const [activeId, setActiveId] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);

  const stop = useCallback(() => {
    if (!supported) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
    setActiveId(null);
    setPaused(false);
  }, [supported]);

  useEffect(() => {
    return () => {
      if (supported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [supported]);

  const toggleSpeak = useCallback(
    (id: string, rawText: string) => {
      if (!supported) return;
      const synth = window.speechSynthesis;

      if (activeId === id) {
        if (paused) {
          synth.resume();
          setPaused(false);
        } else {
          synth.pause();
          setPaused(true);
        }
        return;
      }

      const text = rawText.replace(/\s+/g, ' ').trim();
      if (!text) return;

      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'fr-FR';
      utterance.rate = 1.0;

      const voices = synth.getVoices();
      const frVoice =
        voices.find((v) => v.lang.toLowerCase().startsWith('fr-fr')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('fr'));
      if (frVoice) utterance.voice = frVoice;

      utterance.onend = () => {
        setActiveId(null);
        setPaused(false);
      };
      utterance.onerror = () => {
        setActiveId(null);
        setPaused(false);
      };

      setActiveId(id);
      setPaused(false);
      synth.speak(utterance);
    },
    [activeId, paused, supported]
  );

  return {
    supported,
    activeId,
    paused,
    speaking: activeId !== null && !paused,
    toggleSpeak,
    stop,
  };
}
