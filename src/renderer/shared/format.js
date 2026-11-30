'use strict';

(function (root) {
  const OFF = 'rgba(255,255,255,0.12)';
  const WARN = 70;
  const DANGER = 90;

  function fillColor(p) {
    if (p >= DANGER) return '#FF5A5F';
    if (p >= WARN) return '#FFB547';
    return '#F2F2F2';
  }

  function textColor(p) {
    if (p >= DANGER) return '#FF7B7F';
    if (p >= WARN) return '#FFB547';
    return '#F2F2F2';
  }

  /** n segments; a segment lights when the usage reaches its middle. */
  function ticks(p, n) {
    const out = [];
    for (let i = 0; i < n; i++) out.push((i + 0.5) * (100 / n) <= p ? fillColor(p) : OFF);
    return out;
  }

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  /** "1:12" until reset, or "" when unknown. */
  function untilShort(ms, now) {
    if (!ms) return '';
    const diff = Math.max(0, ms - now);
    const mins = Math.round(diff / 60000);
    if (mins >= 48 * 60) return Math.round(mins / 1440) + '일';
    return Math.floor(mins / 60) + ':' + pad(mins % 60);
  }

  /** "12/03 09:00" in local time. */
  function dateShort(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    return pad(d.getMonth() + 1) + '/' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function ago(ms, now) {
    if (!ms) return '—';
    const mins = Math.floor((now - ms) / 60000);
    if (mins < 1) return 'NOW';
    if (mins < 60) return mins + 'M';
    return Math.floor(mins / 60) + 'H';
  }

  function agoKo(ms, now) {
    if (!ms) return '아직 갱신 전';
    const mins = Math.floor((now - ms) / 60000);
    if (mins < 1) return '방금 갱신';
    if (mins < 60) return mins + '분 전 갱신';
    return Math.floor(mins / 60) + '시간 전 갱신';
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function round(p) {
    return p == null ? '–' : String(Math.round(p));
  }

  root.Fmt = { OFF, fillColor, textColor, ticks, untilShort, dateShort, ago, agoKo, esc, round };
})(window);
