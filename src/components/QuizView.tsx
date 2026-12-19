import React, {useState} from 'react';
import {ArrowRight, Award, CheckCircle2, RotateCcw, Sparkles, XCircle} from 'lucide-react';
import {apiUrl} from '../lib/apiClient';
import type {GameRecord, QuizQuestion, QuizStats} from '../types';

interface QuizViewProps {
  games: GameRecord[];
  starterQuestions: QuizQuestion[];
  stats: QuizStats;
  onRecordAnswer: (question: QuizQuestion, isCorrect: boolean) => Promise<void>;
  onSelectGame: (game: GameRecord) => void;
}

const QUIZ_THEMES = [
  'Tous les angles historiques',
  'Créateurs, studios & coulisses',
  'Évolution graphique & game design',
  'Sorties contemporaines & chronologie',
  'Succès, flops commerciaux & adaptations',
  'Arcade vs portages consoles',
];

export const QuizView: React.FC<QuizViewProps> = ({
  games,
  starterQuestions,
  stats,
  onRecordAnswer,
  onSelectGame,
}) => {
  const [questions, setQuestions] = useState<QuizQuestion[]>(starterQuestions);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [sessionScore, setSessionScore] = useState(0);
  const [sessionDone, setSessionDone] = useState(false);
  const [selectedTheme, setSelectedTheme] = useState(QUIZ_THEMES[0]);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentQuestion = questions[currentIndex];
  const accuracy =
    stats.totalAnswered > 0
      ? Math.round((stats.totalCorrect / stats.totalAnswered) * 100)
      : 0;

  const handleSelectAnswer = async (optIndex: number) => {
    if (selectedOption !== null || !currentQuestion) return;
    setSelectedOption(optIndex);
    const isCorrect = optIndex === currentQuestion.correctIndex;
    if (isCorrect) setSessionScore((s) => s + 1);
    await onRecordAnswer(currentQuestion, isCorrect);
  };

  const handleNext = () => {
    if (currentIndex + 1 >= questions.length) {
      setSessionDone(true);
    } else {
      setCurrentIndex((i) => i + 1);
      setSelectedOption(null);
    }
  };

  const handleRestartSame = () => {
    setCurrentIndex(0);
    setSelectedOption(null);
    setSessionScore(0);
    setSessionDone(false);
  };

  const handleGenerateNewQuiz = async () => {
    setGenerating(true);
    setError(null);
    try {
      const sampled = [...games]
        .sort(() => Math.random() - 0.5)
        .slice(0, 35)
        .map((g) => ({
          id: g.id,
          name: g.name,
          systemName: g.systemName,
          releaseYear: g.releaseYear,
          developer: g.developer,
          genre: g.genre,
        }));
      const res = await fetch(apiUrl('/api/history/quiz'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          games: sampled,
          theme: selectedTheme === QUIZ_THEMES[0] ? undefined : selectedTheme,
          count: 6,
        }),
      });
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        setError(`Réponse inattendue du serveur (HTTP ${res.status}). Vérifiez le relais Node.`);
        return;
      }
      const data = (await res.json()) as {questions?: QuizQuestion[]; error?: string};
      if (!res.ok || !data.questions || data.questions.length === 0) {
        setError(data.error || 'Impossible de générer un nouveau quiz.');
        return;
      }
      setQuestions(data.questions);
      setCurrentIndex(0);
      setSelectedOption(null);
      setSessionScore(0);
      setSessionDone(false);
    } catch {
      setError('Connexion requise pour générer de nouvelles questions.');
    } finally {
      setGenerating(false);
    }
  };

  const linkedGame = currentQuestion
    ? games.find(
        (g) =>
          g.id === currentQuestion.gameId ||
          g.name.toLowerCase() === currentQuestion.gameName.toLowerCase()
      )
    : undefined;

  return (
    <div className="space-y-3 pb-6">
      {/* Compact 4-KPI Strip */}
      <section className="grid grid-cols-4 gap-2">
        <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-2.5 text-center">
          <div className="text-[10px] text-[#94A3C4]">Précision</div>
          <div className="font-mono-tabular text-base font-semibold text-[#EEF2FA]">
            {accuracy}%
          </div>
        </div>
        <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-2.5 text-center">
          <div className="text-[10px] text-[#94A3C4]">Série</div>
          <div className="font-mono-tabular text-base font-semibold text-[#5EA2F8]">
            {stats.currentStreak}
          </div>
        </div>
        <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-2.5 text-center">
          <div className="text-[10px] text-[#94A3C4]">Record</div>
          <div className="font-mono-tabular text-base font-semibold text-[#EEF2FA]">
            {stats.bestStreak}
          </div>
        </div>
        <div className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-2.5 text-center">
          <div className="text-[10px] text-[#94A3C4]">Maîtrisés</div>
          <div className="font-mono-tabular text-base font-semibold text-[#EEF2FA]">
            {stats.masteredGameIds.length}
          </div>
        </div>
      </section>

      {/* Compact Theme + Generate Bar */}
      <section className="flex flex-col sm:flex-row gap-2 rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-2.5">
        <select
          aria-label="Thématique du quiz"
          value={selectedTheme}
          onChange={(e) => setSelectedTheme(e.target.value)}
          className="min-h-[40px] flex-1 rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-3 text-xs text-[#EEF2FA] focus:border-[#5EA2F8] focus:outline-none"
        >
          {QUIZ_THEMES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleGenerateNewQuiz}
          disabled={generating || games.length === 0}
          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#5EA2F8] px-4 text-xs font-semibold text-[#060B16] hover:bg-[#77B2FA] disabled:opacity-50 shrink-0"
        >
          <Sparkles className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} />
          <span>{generating ? 'Création…' : 'Nouveau quiz'}</span>
        </button>
      </section>

      {error && (
        <div className="rounded-xl border border-[#E07A5F]/40 bg-[#E07A5F]/10 p-3 text-xs text-[#EEF2FA]">
          {error}
        </div>
      )}

      {sessionDone ? (
        <section className="rounded-xl border border-[#5EA2F8]/35 bg-[#0E1628] p-6 text-center space-y-4">
          <Award className="mx-auto h-8 w-8 text-[#5EA2F8]" />
          <div>
            <p className="text-xs text-[#5EA2F8]">Session terminée</p>
            <h2 className="mt-1 font-editorial text-2xl font-medium text-[#EEF2FA]">
              {sessionScore} / {questions.length}
            </h2>
          </div>
          <div className="flex justify-center gap-2.5">
            <button
              type="button"
              onClick={handleRestartSame}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#94A3C4]/15 bg-[#070B14] px-3.5 text-xs text-[#EEF2FA]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Rejouer</span>
            </button>
            <button
              type="button"
              onClick={handleGenerateNewQuiz}
              disabled={generating}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-[#5EA2F8] px-4 text-xs font-semibold text-[#060B16]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Série suivante</span>
            </button>
          </div>
        </section>
      ) : (
        currentQuestion && (
          <section className="rounded-xl border border-[#94A3C4]/15 bg-[#0E1628] p-3.5 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2 text-[11px] text-[#94A3C4]">
              <span className="font-mono-tabular text-[#5EA2F8]">
                Q{currentIndex + 1}/{questions.length} · {currentQuestion.axisLabel}
              </span>
              <span className="font-medium text-[#EEF2FA] truncate">
                {currentQuestion.gameName}
              </span>
            </div>

            <h2 className="font-editorial text-lg sm:text-xl font-medium leading-snug text-[#EEF2FA]">
              {currentQuestion.question}
            </h2>

            <div className="space-y-2">
              {currentQuestion.options.map((opt, idx) => {
                const answered = selectedOption !== null;
                const isCorrect = idx === currentQuestion.correctIndex;
                const isSelected = idx === selectedOption;

                let btnStyle =
                  'border-[#94A3C4]/15 bg-[#070B14] text-[#EEF2FA] hover:border-[#5EA2F8]/50';
                if (answered) {
                  if (isCorrect) {
                    btnStyle = 'border-[#5EA2F8] bg-[#5EA2F8]/15 text-[#EEF2FA]';
                  } else if (isSelected) {
                    btnStyle = 'border-[#E07A5F] bg-[#E07A5F]/15 text-[#EEF2FA]';
                  } else {
                    btnStyle = 'border-[#94A3C4]/10 bg-[#070B14]/50 text-[#94A3C4]';
                  }
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={answered}
                    onClick={() => handleSelectAnswer(idx)}
                    className={`min-h-[44px] flex w-full items-center justify-between gap-2.5 rounded-lg border px-3 py-2 text-left text-xs sm:text-sm ${btnStyle}`}
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="font-mono-tabular text-[#5EA2F8]">
                        {String.fromCharCode(65 + idx)}.
                      </span>
                      <span>{opt}</span>
                    </div>
                    {answered && isCorrect && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#5EA2F8]" />
                    )}
                    {answered && isSelected && !isCorrect && (
                      <XCircle className="h-4 w-4 shrink-0 text-[#E07A5F]" />
                    )}
                  </button>
                );
              })}
            </div>

            {selectedOption !== null && (
              <div className="rounded-lg border border-[#94A3C4]/15 bg-[#070B14] p-3 space-y-2.5">
                <p className="text-xs leading-relaxed text-[#EEF2FA]/90">
                  {currentQuestion.explanation}
                </p>

                <div className="flex items-center justify-between gap-2 border-t border-[#94A3C4]/12 pt-2">
                  {linkedGame ? (
                    <button
                      type="button"
                      onClick={() => onSelectGame(linkedGame)}
                      className="text-xs font-medium text-[#5EA2F8] hover:underline truncate"
                    >
                      Fiche {linkedGame.name} →
                    </button>
                  ) : (
                    <span />
                  )}

                  <button
                    type="button"
                    onClick={handleNext}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-[#5EA2F8] px-3.5 text-xs font-semibold text-[#060B16] shrink-0"
                  >
                    <span>
                      {currentIndex + 1 >= questions.length ? 'Bilan' : 'Suivante'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </section>
        )
      )}
    </div>
  );
};
