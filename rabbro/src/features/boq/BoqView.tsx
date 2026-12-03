import { useMemo, useState } from 'react';
import { writeText } from '@tauri-apps/plugin-clipboard-manager';
import { api, fmt, rp } from '../../api/commands';
import type { AppSnapshot, BoqRowView, CatalogEntry } from '../../types/app';

interface Props {
  snapshot: AppSnapshot;
  onSnapshot: (snap: AppSnapshot) => void;
  onToast: (msg: string) => void;
  onUpdateMeta: (patch: Record<string, unknown>) => void;
}

export function BoqView({ snapshot, onSnapshot, onToast, onUpdateMeta }: Props) {
  const [query, setQuery] = useState('');
  const [divFilter, setDivFilter] = useState('');
  const [armClear, setArmClear] = useState(false);
  const [showMeta, setShowMeta] = useState(false);

  const { state, divs = {}, catalog = [], boq, default_filename = '' } = snapshot;
  const rows = boq?.rows ?? [];
  const lineCount = boq?.item_count ?? 0;
  const subtotal = boq?.subtotal ?? 0;
  const tax = boq?.ppn_amount ?? 0;
  const grandTotal = boq?.grand_total ?? 0;

  const filteredCatalog = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return catalog.filter((it) => {
      if (divFilter && it.dv !== divFilter) return false;
      const hay = `${it.k} ${it.u} ${it.g}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [catalog, query, divFilter]);

  const subdivSuggestions = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const it of catalog) {
      if (!map[it.dv]) map[it.dv] = [];
      if (!map[it.dv].includes(it.g)) map[it.dv].push(it.g);
    }
    return map;
  }, [catalog]);

  const handleAddItem = async (it: CatalogEntry) => {
    try {
      onSnapshot(await api.addBoqLine(it.k));
      onToast(`+ ${it.k}`);
    } catch (e) {
      onToast(String(e));
    }
  };

  const handleClear = async () => {
    if (!state.lines.length) return;
    if (!armClear) {
      setArmClear(true);
      setTimeout(() => setArmClear(false), 3000);
      return;
    }
    setArmClear(false);
    onSnapshot(await api.clearBoq());
    onToast('BoQ dikosongkan');
  };

  const handleCopyTsv = async () => {
    try {
      const tsv = await api.getBoqTsv();
      try {
        await writeText(tsv);
      } catch {
        await navigator.clipboard.writeText(tsv);
      }
      onToast('Tabel disalin ke clipboard');
    } catch (e) {
      onToast(`Gagal menyalin: ${String(e)}`);
    }
  };

  const handleExportCsv = async () => {
    try {
      if (await api.exportCsvDialog()) onToast('CSV disimpan');
    } catch (e) {
      onToast(String(e));
    }
  };

  const renderRow = (row: BoqRowView, idx: number) => {
    if (row.kind === 'dv') {
      return (
        <tr key={`dv-${row.key}-${idx}`} className="row-dv">
          <td colSpan={5}>{row.label}</td>
          <td className="num">{rp(row.sum)}</td>
          <td></td>
        </tr>
      );
    }
    if (row.kind === 'sd') {
      return (
        <tr key={`sd-${row.key}-${idx}`} className="row-sd">
          <td colSpan={5}>{row.label}</td>
          <td className="num">{rp(row.sum)}</td>
          <td></td>
        </tr>
      );
    }

    const isEditablePrice = row.custom || row.man;
    const rawLine = state.lines.find((l) => l.id === row.id);
    const editPrice = rawLine ? rawLine.price : row.rate;

    return (
      <tr key={`line-${row.id}`}>
        <td style={{ color: 'var(--mute)', fontSize: 11.5 }}>{row.no}</td>
        <td>
          {row.custom ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <input
                  type="text"
                  className="cell-in"
                  style={{ fontWeight: 500 }}
                  value={row.u}
                  placeholder="Uraian pekerjaan custom"
                  onChange={(e) =>
                    api
                      .updateBoqLine({ id: row.id, u: e.target.value })
                      .then(onSnapshot)
                  }
                />
                <span className="tag">CUSTOM</span>
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                <select
                  className="cell-in sub"
                  style={{ width: 'auto', maxWidth: 220 }}
                  value={row.dv}
                  onChange={(e) =>
                    api
                      .updateBoqLine({ id: row.id, dv: e.target.value })
                      .then(onSnapshot)
                  }
                >
                  <option value="">Pekerjaan Tambahan</option>
                  {Object.entries(divs)
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([k, v]) => (
                      <option key={k} value={k}>
                        Divisi {k} {v}
                      </option>
                    ))}
                </select>
                <input
                  type="text"
                  className="cell-in sub"
                  list={`boq-sdl-${row.dv}`}
                  disabled={!row.dv}
                  value={row.g}
                  placeholder={row.dv ? 'Subdivisi' : ''}
                  onChange={(e) =>
                    api
                      .updateBoqLine({ id: row.id, g: e.target.value })
                      .then(onSnapshot)
                  }
                />
              </div>
            </>
          ) : (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="code-txt">{row.k}</span>
                {row.man && <span className="tag">MANUAL</span>}
              </div>
              <div>{row.u}</div>
            </div>
          )}
          <input
            type="text"
            className="cell-in sub"
            value={row.note}
            placeholder="Tambah catatan..."
            onChange={(e) =>
              api
                .updateBoqLine({ id: row.id, note: e.target.value })
                .then(onSnapshot)
            }
          />
        </td>
        <td>
          {isEditablePrice ? (
            <input
              type="text"
              className="cell-in"
              value={row.s}
              onChange={(e) =>
                api
                  .updateBoqLine({ id: row.id, s: e.target.value })
                  .then(onSnapshot)
              }
            />
          ) : (
            <span style={{ color: 'var(--mute)' }}>{row.s}</span>
          )}
        </td>
        <td>
          <input
            type="number"
            min={0}
            step="any"
            className="cell-in num"
            value={row.qty || ''}
            placeholder="0"
            onChange={(e) =>
              api
                .updateBoqLine({
                  id: row.id,
                  qty: parseFloat(e.target.value) || 0,
                })
                .then(onSnapshot)
            }
          />
        </td>
        <td className="num">
          {isEditablePrice ? (
            <input
              type="number"
              min={0}
              step="any"
              className="cell-in num"
              value={editPrice || ''}
              placeholder="0"
              onChange={(e) =>
                api
                  .updateBoqLine({
                    id: row.id,
                    price: parseFloat(e.target.value) || 0,
                  })
                  .then(onSnapshot)
              }
            />
          ) : (
            rp(row.rate)
          )}
        </td>
        <td className="num" style={{ fontWeight: 500 }}>
          {rp(row.sum)}
        </td>
        <td className="row-actions">
          <button
            className="icon-btn"
            title="Gandakan"
            onClick={() => api.duplicateBoqLine(row.id).then(onSnapshot)}
          >
            ⧉
          </button>
          <button
            className="icon-btn danger"
            title="Hapus"
            onClick={() => api.deleteBoqLine(row.id).then(onSnapshot)}
          >
            ✕
          </button>
        </td>
      </tr>
    );
  };

  let lastGroup = '';

  return (
    <div className="boq-split">
      {/* Left: Compact Catalog */}
      <aside className="catalog-pane">
        <div className="catalog-head">
          <div className="catalog-head-top">
            <span>Katalog AHS</span>
            <span>
              {filteredCatalog.length}/{catalog.length}
            </span>
          </div>
          <select
            value={divFilter}
            onChange={(e) => setDivFilter(e.target.value)}
            aria-label="Filter divisi"
          >
            <option value="">Semua divisi</option>
            {Object.entries(divs)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([k, v]) => (
                <option key={k} value={k}>
                  Div {k} — {v}
                </option>
              ))}
          </select>
          <input
            type="text"
            placeholder="Cari kode / uraian..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="catalog-scroll">
          {filteredCatalog.length === 0 ? (
            <div className="empty">Tidak ada item cocok.</div>
          ) : (
            filteredCatalog.map((it) => {
              const showGroup = it.g !== lastGroup;
              lastGroup = it.g;
              const price = state.basis === 'b' ? it.b : it.h;
              const price0 = state.basis === 'b' ? it.b0 : it.h0;
              const changed = Math.abs(price0 - price) > 0.5;
              return (
                <div key={it.k}>
                  {showGroup && <div className="cat-group">{it.g}</div>}
                  <div
                    className="cat-row"
                    onClick={() => handleAddItem(it)}
                    title="Klik untuk menambahkan ke BoQ"
                  >
                    <div className="cat-row-main">
                      <div className="cat-row-top">
                        <span>
                          {it.k}
                          {it.usr && <span className="tag soft">BUATAN</span>}
                        </span>
                        <span>
                          {it.m ? (
                            <span className="tag">MANUAL</span>
                          ) : (
                            <>
                              {changed && (
                                <span className="old-price">{rp(price0)}</span>
                              )}
                              Rp {rp(price)}/{it.s}
                            </>
                          )}
                        </span>
                      </div>
                      <div className="cat-row-name">{it.u}</div>
                    </div>
                    <button
                      className="cat-add-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAddItem(it);
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Right: Spreadsheet BoQ */}
      <section className="boq-pane">
        <div className="pane-toolbar">
          <button
            className="meta-pill"
            onClick={() => setShowMeta((v) => !v)}
            title="Klik untuk edit detail proyek & dokumen"
          >
            <span>
              {state.proj || 'Proyek Baru'} · Rev {state.rev || '0'} ·{' '}
              {state.date || '—'}
            </span>
            <span style={{ color: 'var(--mute)' }}>{showMeta ? '▴' : '▾'}</span>
          </button>

          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={() => api.addBoqLine().then(onSnapshot)}>
              + Item Custom
            </button>
            <button className="ghost" onClick={handleClear}>
              {armClear ? 'Klik lagi untuk hapus' : 'Kosongkan'}
            </button>
          </div>
        </div>

        {showMeta && (
          <div className="meta-drawer">
            <label className="field">
              Proyek
              <input
                type="text"
                value={state.proj}
                onChange={(e) => onUpdateMeta({ proj: e.target.value })}
              />
            </label>
            <label className="field">
              Perusahaan
              <input
                type="text"
                value={state.company}
                onChange={(e) => onUpdateMeta({ company: e.target.value })}
              />
            </label>
            <label className="field">
              Dibuat oleh
              <input
                type="text"
                value={state.by}
                onChange={(e) => onUpdateMeta({ by: e.target.value })}
              />
            </label>
            <label className="field">
              Tanggal
              <input
                type="date"
                value={state.date}
                onChange={(e) => onUpdateMeta({ date: e.target.value })}
              />
            </label>
            <label className="field">
              Revisi No
              <input
                type="text"
                value={state.rev}
                onChange={(e) => onUpdateMeta({ rev: e.target.value })}
              />
            </label>
            <label className="field">
              Nama File Ekspor
              <input
                type="text"
                value={state.fname}
                placeholder={default_filename}
                onChange={(e) => onUpdateMeta({ fname: e.target.value })}
              />
            </label>
          </div>
        )}

        <div className="sheet-scroll">
          <table className="sheet" style={{ minWidth: 700 }}>
            <thead>
              <tr>
                <th style={{ width: 38 }}>No</th>
                <th>Uraian &amp; Catatan</th>
                <th style={{ width: 68 }}>Sat</th>
                <th className="n" style={{ width: 96 }}>
                  Volume
                </th>
                <th className="n" style={{ width: 124 }}>
                  Harga Satuan
                </th>
                <th className="n" style={{ width: 132 }}>
                  Jumlah (Rp)
                </th>
                <th style={{ width: 58 }}></th>
              </tr>
            </thead>
            <tbody>
              {lineCount === 0 || rows.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <div className="empty">
                      BoQ kosong. Klik item di katalog sebelah kiri untuk
                      menambahkan pekerjaan.
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map(renderRow)
              )}
            </tbody>
          </table>
        </div>

        {/* Pinned Totals Bar */}
        <div className="totals-bar">
          <div className="totals-actions">
            <button onClick={handleExportCsv}>CSV</button>
            <button onClick={handleCopyTsv}>Salin Tabel</button>
          </div>
          <div className="totals-figures">
            <div className="fig-item">
              <span>Subtotal ({lineCount})</span>
              <strong>Rp {rp(subtotal)}</strong>
            </div>
            <div className="fig-item">
              <span>PPN {fmt(state.ppn)}%</span>
              <strong>Rp {rp(tax)}</strong>
            </div>
            <div className="fig-item fig-grand">
              <span>Total RAB</span>
              <strong>Rp {rp(grandTotal)}</strong>
            </div>
          </div>
        </div>

        <div hidden>
          {Object.entries(subdivSuggestions).map(([dv, list]) => (
            <datalist key={dv} id={`boq-sdl-${dv}`}>
              {list.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          ))}
        </div>
      </section>
    </div>
  );
}