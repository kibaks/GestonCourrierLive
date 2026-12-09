import React, { useId, useMemo, useRef, useState } from 'react';
import ExcelJS from 'exceljs';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faFileImport,
  faFileArrowDown,
  faSpinner,
  faTriangleExclamation,
  faCircleCheck,
  faCircleXmark,
  faInfoCircle,
} from '@fortawesome/free-solid-svg-icons';
import AccessibleDialog from '../../components/ui/AccessibleDialog';
import { Role, Utilisateur } from '../../types';

type NewUser = Omit<Utilisateur, 'id' | 'dateCreation' | 'dateModification'>;

interface ImportRow {
  line: number;
  nom: string;
  email: string;
  roleRaw: string;
  role: Role | null;
  direction: string;
  service: string;
  actif: boolean;
  errors: string[];
}

interface Props {
  existingUsers: Utilisateur[];
  roleLabels: Record<Role, string>;
  noun: string;
  onClose: () => void;
  /** Crée un compte (même appel que le formulaire). */
  createUser: (user: NewUser) => Promise<unknown>;
  /** Recharge la liste une fois l'import terminé. */
  onDone: () => Promise<void> | void;
}

const HEADERS = ['Nom', 'Email', 'Rôle', 'Direction', 'Service', 'Actif'];
const MAX_ROWS = 1000;

const norm = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

const HEADER_ALIASES: Record<string, keyof Pick<ImportRow, 'nom' | 'email' | 'roleRaw' | 'direction' | 'service'> | 'actif'> = {
  nom: 'nom', nomcomplet: 'nom', name: 'nom', nometprenom: 'nom',
  email: 'email', mail: 'email', courriel: 'email', adresseemail: 'email', adressemail: 'email',
  role: 'roleRaw', fonction: 'roleRaw', profil: 'roleRaw',
  direction: 'direction',
  service: 'service',
  actif: 'actif', statut: 'actif', active: 'actif',
};

const cellText = (value: ExcelJS.CellValue): string => {
  if (value == null) return '';
  if (typeof value === 'object') {
    if ('text' in value && typeof value.text === 'string') return value.text;
    if ('richText' in value) return value.richText.map((r) => r.text).join('');
    if ('result' in value) return String(value.result ?? '');
    if (value instanceof Date) return value.toISOString();
  }
  return String(value);
};

/** Découpe une ligne CSV (séparateur ; ou ,) en respectant les guillemets. */
const splitCsvLine = (line: string, sep: string): string[] => {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
};

async function readTable(file: File): Promise<string[][]> {
  if (/\.csv$/i.test(file.name) || file.type === 'text/csv') {
    const raw = await file.text();
    const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw; // retire le BOM UTF-8
    const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
    const sep = (lines[0]?.split(';').length ?? 0) >= (lines[0]?.split(',').length ?? 0) ? ';' : ',';
    return lines.map((l) => splitCsvLine(l, sep).map((v) => v.trim()));
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const rows: string[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const values: string[] = [];
    for (let c = 1; c <= Math.max(row.cellCount, HEADERS.length); c++) values.push(cellText(row.getCell(c).value).trim());
    rows.push(values);
  });
  return rows;
}

const ImportEmployesDialog: React.FC<Props> = ({ existingUsers, roleLabels, noun, onClose, createUser, onDone }) => {
  const uid = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [parseError, setParseError] = useState('');
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ created: number; failed: { line: number; email: string; message: string }[] } | null>(null);

  const roleLookup = useMemo(() => {
    const map = new Map<string, Role>();
    (Object.values(Role) as Role[]).forEach((r) => {
      map.set(norm(r), r);
      map.set(norm(roleLabels[r]), r);
    });
    map.set('dg', Role.DIRECTEUR_GENERAL);
    map.set('chef', Role.CHEF_SERVICE);
    map.set('chefdeservice', Role.CHEF_SERVICE);
    map.set('secretaire', Role.SECRETAIRE);
    return map;
  }, [roleLabels]);

  const validRows = rows.filter((r) => r.errors.length === 0);
  const invalidRows = rows.length - validRows.length;

  const parse = async (file: File) => {
    setParsing(true);
    setParseError('');
    setRows([]);
    setResult(null);
    setFileName(file.name);
    try {
      const table = await readTable(file);
      if (table.length < 2) throw new Error('Le fichier ne contient aucune ligne de données sous l’en-tête.');
      const header = table[0].map((h) => HEADER_ALIASES[norm(h)]);
      if (!header.includes('nom') || !header.includes('email')) {
        throw new Error('Colonnes « Nom » et « Email » introuvables. Utilisez le modèle proposé.');
      }
      const data = table.slice(1, MAX_ROWS + 1);
      const existingEmails = new Set(existingUsers.map((u) => u.email.trim().toLowerCase()));
      const hasDG = existingUsers.some((u) => u.role === Role.DIRECTEUR_GENERAL);
      const seen = new Map<string, number>();
      let dgInFile = 0;

      const parsed: ImportRow[] = data.map((cells, i) => {
        const get = (key: string) => {
          const idx = header.indexOf(key as never);
          return idx >= 0 ? (cells[idx] ?? '').trim() : '';
        };
        const nom = get('nom');
        const email = get('email').toLowerCase();
        const roleRaw = get('roleRaw');
        const actifRaw = norm(get('actif'));
        const role = roleRaw ? roleLookup.get(norm(roleRaw)) ?? null : Role.AGENT;
        const errors: string[] = [];
        if (!nom) errors.push('Nom manquant');
        if (!email) errors.push('E-mail manquant');
        else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('E-mail invalide');
        else if (existingEmails.has(email)) errors.push('Compte déjà existant');
        else if (seen.has(email)) errors.push(`Doublon de la ligne ${seen.get(email)}`);
        if (!role) errors.push(`Rôle inconnu « ${roleRaw} »`);
        if (role === Role.SUPER_ADMIN) errors.push('Rôle Super administrateur non importable');
        if (role === Role.DIRECTEUR_GENERAL) {
          dgInFile += 1;
          if (hasDG || dgInFile > 1) errors.push('Un seul Directeur général autorisé');
        }
        if (email && !seen.has(email)) seen.set(email, i + 2);
        return {
          line: i + 2,
          nom,
          email,
          roleRaw,
          role,
          direction: get('direction'),
          service: get('service'),
          actif: !['non', 'no', 'false', '0', 'inactif', 'desactive'].includes(actifRaw),
          errors,
        };
      });
      setRows(parsed);
      if (table.length - 1 > MAX_ROWS) setParseError(`Seules les ${MAX_ROWS} premières lignes sont prises en compte.`);
    } catch (e) {
      setParseError((e as Error).message || 'Lecture du fichier impossible.');
    } finally {
      setParsing(false);
    }
  };

  const downloadTemplate = async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Employés');
    ws.columns = HEADERS.map((h) => ({ header: h, key: h, width: h === 'Email' || h === 'Direction' ? 32 : 22 }));
    ws.getRow(1).font = { bold: true };
    ws.addRow(['Jean Mukendi', 'jean.mukendi@exemple.cd', roleLabels[Role.AGENT], 'Direction Administrative et Financière', 'Service Comptabilité', 'Oui']);
    const help = wb.addWorksheet('Rôles acceptés');
    help.columns = [{ header: 'Rôle (libellé ou code)', key: 'r', width: 30 }, { header: 'Code', key: 'c', width: 24 }];
    help.getRow(1).font = { bold: true };
    (Object.values(Role) as Role[]).filter((r) => r !== Role.SUPER_ADMIN).forEach((r) => help.addRow([roleLabels[r], r]));
    const buffer = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'modele-import-employes.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  };

  const runImport = async () => {
    setImporting(true);
    setProgress(0);
    const failed: { line: number; email: string; message: string }[] = [];
    let created = 0;
    for (const row of validRows) {
      try {
        await createUser({
          nom: row.nom,
          email: row.email,
          role: row.role as Role,
          direction: row.direction || undefined,
          service: row.service || undefined,
          actif: row.actif,
          estSecrétaireDG: false,
        });
        created += 1;
      } catch (e) {
        failed.push({ line: row.line, email: row.email, message: (e as Error)?.message || 'Erreur inconnue' });
      }
      setProgress((p) => p + 1);
    }
    setResult({ created, failed });
    setImporting(false);
    await onDone();
  };

  const reset = () => {
    setRows([]);
    setFileName('');
    setParseError('');
    setResult(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <AccessibleDialog
      onClose={onClose}
      closeDisabled={importing}
      closeOnBackdrop={!importing && rows.length === 0}
      icon={<FontAwesomeIcon icon={faFileImport} />}
      title={`Importer des ${noun}s`}
      description="Depuis un fichier Excel (.xlsx) ou CSV. Les comptes existants ne sont pas modifiés."
      footer={
        result ? (
          <div className="workspace-actions">
            <button type="button" className="workspace-button secondary" onClick={reset}>Importer un autre fichier</button>
            <button type="button" className="workspace-button" onClick={onClose} data-autofocus>Terminer</button>
          </div>
        ) : (
          <>
            <button type="button" className="staff-quiet-button" onClick={downloadTemplate} disabled={importing}>
              <FontAwesomeIcon icon={faFileArrowDown} aria-hidden="true" />
              Télécharger le modèle
            </button>
            <div className="workspace-actions">
              <button type="button" className="workspace-button secondary" onClick={onClose} disabled={importing}>Annuler</button>
              <button type="button" className="workspace-button" onClick={runImport} disabled={importing || validRows.length === 0}>
                {importing
                  ? <><FontAwesomeIcon icon={faSpinner} spin aria-hidden="true" /> Import {progress}/{validRows.length}…</>
                  : <>Importer {validRows.length > 0 ? `${validRows.length} compte${validRows.length > 1 ? 's' : ''}` : ''}</>}
              </button>
            </div>
          </>
        )
      }
    >
      {result ? (
        <div className="staff-form" role="status">
          <p className="staff-callout staff-callout--info">
            <FontAwesomeIcon icon={faCircleCheck} aria-hidden="true" />
            <span><strong>{result.created}</strong> compte{result.created > 1 ? 's' : ''} créé{result.created > 1 ? 's' : ''}{result.failed.length > 0 ? `, ${result.failed.length} en échec` : ''}.</span>
          </p>
          {result.failed.length > 0 && (
            <ul className="staff-import-errors">
              {result.failed.map((f) => (
                <li key={f.line}>Ligne {f.line} · {f.email} — {f.message}</li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="staff-form">
          <div className="staff-dropzone">
            <label htmlFor={`${uid}-file`} className="staff-label">Fichier à importer</label>
            <input
              ref={fileRef}
              id={`${uid}-file`}
              type="file"
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              data-autofocus
              disabled={importing || parsing}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) parse(f); }}
              className="staff-file"
            />
            <p className="staff-hint">
              Colonnes attendues : {HEADERS.join(', ')}. Seuls « Nom » et « Email » sont obligatoires ; sans rôle, le compte est créé comme Agent.
            </p>
          </div>

          {parsing && <p className="staff-hint" role="status"><FontAwesomeIcon icon={faSpinner} spin aria-hidden="true" /> Lecture de {fileName}…</p>}
          {parseError && (
            <p className="staff-callout staff-callout--warning" role="alert">
              <FontAwesomeIcon icon={faTriangleExclamation} aria-hidden="true" />
              <span>{parseError}</span>
            </p>
          )}

          {rows.length > 0 && (
            <>
              <p className="staff-callout staff-callout--info" aria-live="polite">
                <FontAwesomeIcon icon={faInfoCircle} aria-hidden="true" />
                <span>
                  <strong>{rows.length}</strong> ligne{rows.length > 1 ? 's' : ''} lue{rows.length > 1 ? 's' : ''} dans {fileName} :{' '}
                  <strong>{validRows.length}</strong> prête{validRows.length > 1 ? 's' : ''} à importer
                  {invalidRows > 0 && <>, <strong>{invalidRows}</strong> ignorée{invalidRows > 1 ? 's' : ''} (voir le détail)</>}.
                </span>
              </p>
              <div className="staff-import-table">
                <table className="staff-table">
                  <caption className="sr-only">Aperçu de l’import</caption>
                  <thead>
                    <tr>
                      <th scope="col">Ligne</th>
                      <th scope="col">Nom / e-mail</th>
                      <th scope="col">Rôle</th>
                      <th scope="col">Affectation</th>
                      <th scope="col">Contrôle</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.line} className={r.errors.length ? 'is-invalid' : undefined}>
                        <td>{r.line}</td>
                        <td>
                          <div className="staff-assign-direction">{r.nom || '—'}</div>
                          <div className="staff-email">{r.email || '—'}</div>
                        </td>
                        <td>{r.role ? roleLabels[r.role] : (r.roleRaw || '—')}</td>
                        <td><div className="staff-assign-service">{[r.direction, r.service].filter(Boolean).join(' · ') || '—'}</div></td>
                        <td>
                          {r.errors.length === 0 ? (
                            <span className="staff-status is-active"><FontAwesomeIcon icon={faCircleCheck} aria-hidden="true" /> Prête</span>
                          ) : (
                            <span className="staff-import-error"><FontAwesomeIcon icon={faCircleXmark} aria-hidden="true" /> {r.errors.join(' · ')}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </AccessibleDialog>
  );
};

export default ImportEmployesDialog;
