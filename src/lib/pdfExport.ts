import {jsPDF} from 'jspdf';
import type {
  AnecdoteEntry,
  CuratedExhibition,
  GameRecord,
  HistoricalComparison,
  HistoricalDossier,
} from '../types';
import {HISTORICAL_AXIS_LABELS} from '../types';

function safeFileName(raw: string): string {
  return (
    raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase()
      .slice(0, 60) || 'archive'
  );
}

function formatDateFr(iso?: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

class PdfWriter {
  doc: jsPDF;
  y: number;
  readonly margin = 16;
  readonly pageWidth: number;
  readonly pageHeight: number;
  readonly contentWidth: number;

  constructor(title: string, subtitle?: string) {
    this.doc = new jsPDF({unit: 'mm', format: 'a4'});
    this.pageWidth = this.doc.internal.pageSize.getWidth();
    this.pageHeight = this.doc.internal.pageSize.getHeight();
    this.contentWidth = this.pageWidth - this.margin * 2;
    this.y = this.margin;

    // Header banner
    this.doc.setFillColor(14, 22, 40);
    this.doc.rect(0, 0, this.pageWidth, subtitle ? 34 : 26, 'F');

    this.doc.setTextColor(94, 162, 248);
    this.doc.setFontSize(8.5);
    this.doc.setFont('helvetica', 'bold');
    this.doc.text('BATOCERA ARCHIVE', this.margin, 10);

    this.doc.setTextColor(238, 242, 250);
    this.doc.setFontSize(15);
    this.doc.setFont('helvetica', 'bold');
    const titleLines = this.doc.splitTextToSize(title, this.contentWidth);
    this.doc.text(titleLines[0] || title, this.margin, 19);

    if (subtitle) {
      this.doc.setTextColor(148, 163, 196);
      this.doc.setFontSize(9.5);
      this.doc.setFont('helvetica', 'normal');
      const subLines = this.doc.splitTextToSize(subtitle, this.contentWidth);
      this.doc.text(subLines[0] || subtitle, this.margin, 27);
      this.y = 42;
    } else {
      this.y = 34;
    }
  }

  private ensureSpace(needed = 12) {
    if (this.y + needed > this.pageHeight - this.margin) {
      this.doc.addPage();
      this.y = this.margin;
    }
  }

  addSectionTitle(label: string) {
    this.ensureSpace(14);
    this.y += 3;
    this.doc.setDrawColor(94, 162, 248);
    this.doc.setLineWidth(0.5);
    this.doc.line(this.margin, this.y, this.margin + 18, this.y);
    this.y += 5;

    this.doc.setTextColor(14, 22, 40);
    this.doc.setFontSize(11);
    this.doc.setFont('helvetica', 'bold');
    const lines = this.doc.splitTextToSize(label, this.contentWidth);
    for (const line of lines) {
      this.ensureSpace(7);
      this.doc.text(line, this.margin, this.y);
      this.y += 5.5;
    }
    this.y += 1;
  }

  addParagraph(text: string, italic = false) {
    const clean = (text || '').trim();
    if (!clean) return;
    this.doc.setTextColor(35, 43, 60);
    this.doc.setFontSize(9.8);
    this.doc.setFont('helvetica', italic ? 'italic' : 'normal');
    const paragraphs = clean.split(/\n+/);
    for (const para of paragraphs) {
      const lines = this.doc.splitTextToSize(para, this.contentWidth);
      for (const line of lines) {
        this.ensureSpace(5.5);
        this.doc.text(line, this.margin, this.y);
        this.y += 4.8;
      }
      this.y += 2;
    }
  }

  addMetaLine(text: string) {
    this.ensureSpace(6);
    this.doc.setTextColor(100, 116, 139);
    this.doc.setFontSize(8.8);
    this.doc.setFont('helvetica', 'normal');
    const lines = this.doc.splitTextToSize(text, this.contentWidth);
    for (const line of lines) {
      this.ensureSpace(5);
      this.doc.text(line, this.margin, this.y);
      this.y += 4.3;
    }
    this.y += 2;
  }

  save(filename: string) {
    const totalPages = this.doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i += 1) {
      this.doc.setPage(i);
      this.doc.setTextColor(148, 163, 196);
      this.doc.setFontSize(8);
      this.doc.setFont('helvetica', 'normal');
      this.doc.text(
        `Batocera Archive · Page ${i} / ${totalPages}`,
        this.pageWidth / 2,
        this.pageHeight - 8,
        {align: 'center'}
      );
    }
    this.doc.save(filename);
  }
}

export function exportDossierPdf(dossier: HistoricalDossier, game?: GameRecord) {
  const subtitleParts = [
    game?.systemName,
    game?.releaseYear ? String(game.releaseYear) : undefined,
    dossier.focusAngle ? `Angle : ${dossier.focusAngle}` : undefined,
    formatDateFr(dossier.generatedAt),
  ].filter(Boolean);

  const w = new PdfWriter(dossier.gameName, subtitleParts.join(' · '));

  if (game?.developer || game?.publisher || game?.genre) {
    w.addMetaLine(
      [
        game.developer ? `Développeur : ${game.developer}` : undefined,
        game.publisher ? `Éditeur : ${game.publisher}` : undefined,
        game.genre ? `Genre : ${game.genre}` : undefined,
      ]
        .filter(Boolean)
        .join(' · ')
    );
  }

  w.addSectionTitle('01. Contexte & Créateurs');
  w.addParagraph(dossier.eraContext);
  if (dossier.creatorsAndStudio.keyCreators.length > 0) {
    w.addMetaLine(`Créateurs clés : ${dossier.creatorsAndStudio.keyCreators.join(', ')}`);
  }
  w.addParagraph(dossier.creatorsAndStudio.studioStory);
  w.addParagraph(dossier.creatorsAndStudio.signatureStyle, true);

  w.addSectionTitle('02. Technique, Graphismes & Audio');
  w.addParagraph(dossier.graphicsAndTech.hardwareNotes);
  w.addParagraph(dossier.graphicsAndTech.visualInnovations);
  w.addParagraph(dossier.graphicsAndTech.audioNotes);

  w.addSectionTitle('03. Game Design & Héritage');
  w.addParagraph(dossier.gameDesignEvolution.coreMechanics);
  w.addParagraph(dossier.gameDesignEvolution.legacyAndInfluence);

  w.addSectionTitle('04. Destin commercial, Arcade & Adaptations');
  w.addMetaLine(`Verdict : ${dossier.commercialFate.verdictLabel}`);
  w.addParagraph(dossier.commercialFate.explanation);
  w.addParagraph(dossier.commercialFate.salesContext);
  w.addParagraph(`Arcade / Console : ${dossier.arcadeVsConsole.comparison}`);
  w.addParagraph(`Adaptations : ${dossier.mediaAdaptations.details}`);

  if (dossier.anecdotes.length > 0) {
    w.addSectionTitle(`05. Anecdotes (${dossier.anecdotes.length})`);
    for (const a of dossier.anecdotes) {
      w.addMetaLine(`[${a.category}] ${a.title}`);
      w.addParagraph(a.detail);
    }
  }

  if (dossier.collectionParallels.length > 0) {
    w.addSectionTitle(`06. Parallèles dans la collection (${dossier.collectionParallels.length})`);
    for (const p of dossier.collectionParallels) {
      w.addMetaLine(`${p.axisLabel} — ${p.targetGameName}`);
      w.addParagraph(p.connectionSummary);
      if (p.contrastHighlight) w.addParagraph(p.contrastHighlight, true);
    }
  }

  w.save(`dossier-${safeFileName(dossier.gameName)}.pdf`);
}

export function exportExhibitionPdf(exhibition: CuratedExhibition, linkedGames: GameRecord[]) {
  const subtitle = [
    HISTORICAL_AXIS_LABELS[exhibition.axis],
    exhibition.topic ? `Sujet : ${exhibition.topic}` : undefined,
    formatDateFr(exhibition.createdAt),
  ]
    .filter(Boolean)
    .join(' · ');

  const w = new PdfWriter(exhibition.title, subtitle);
  if (exhibition.subtitle) {
    w.addParagraph(exhibition.subtitle, true);
  }

  w.addSectionTitle('Note de commissariat');
  w.addParagraph(exhibition.curatorialNote);

  if (linkedGames.length > 0) {
    w.addSectionTitle(`Œuvres présentées (${linkedGames.length})`);
    for (const g of linkedGames) {
      w.addMetaLine(
        `${g.name} — ${g.systemName}${g.releaseYear ? ` (${g.releaseYear})` : ''}${g.developer ? ` · ${g.developer}` : ''}`
      );
      if (g.desc) w.addParagraph(g.desc.slice(0, 320));
    }
  }

  w.save(`histoire-${safeFileName(exhibition.title)}.pdf`);
}

export function exportComparisonPdf(
  comparison: HistoricalComparison,
  gameA?: GameRecord,
  gameB?: GameRecord
) {
  const title = gameA && gameB ? `${gameA.name} vs ${gameB.name}` : comparison.headline;
  const subtitle = [
    comparison.focusAxis,
    comparison.sharedAxes.join(' · '),
    formatDateFr(comparison.createdAt),
  ]
    .filter(Boolean)
    .join(' — ');

  const w = new PdfWriter(title, subtitle);
  w.addSectionTitle(comparison.headline);
  w.addParagraph(comparison.synthesis);

  w.addSectionTitle('Lien inattendu');
  w.addParagraph(comparison.surprisingLink, true);

  w.addSectionTitle('Graphismes & Matériel');
  w.addParagraph(comparison.graphicsComparison);

  w.addSectionTitle('Game Design');
  w.addParagraph(comparison.gameDesignComparison);

  w.addSectionTitle('Destin commercial & Contexte');
  w.addParagraph(comparison.commercialComparison);
  w.addParagraph(comparison.creatorsAndContext);

  w.save(`parallele-${safeFileName(title)}.pdf`);
}

export function exportAnecdotePdf(anecdote: AnecdoteEntry) {
  const subtitle = [
    anecdote.category,
    anecdote.gameName,
    anecdote.systemName,
    anecdote.releaseYear ? String(anecdote.releaseYear) : undefined,
    formatDateFr(anecdote.createdAt),
  ]
    .filter(Boolean)
    .join(' · ');

  const w = new PdfWriter(anecdote.title, subtitle);
  w.addSectionTitle('Anecdote historique');
  w.addParagraph(anecdote.detail);
  w.save(`anecdote-${safeFileName(anecdote.gameName)}-${safeFileName(anecdote.title)}.pdf`);
}
