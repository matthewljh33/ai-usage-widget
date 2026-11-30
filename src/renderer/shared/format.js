'use strict';

(function (root) {
  const OFF = 'rgba(255,255,255,0.12)';
  // Figures are remaining % (100 = untouched). Amber at 30% left, red at 10% left.
  const WARN = 30;
  const DANGER = 10;

  function fillColor(p) {
    if (p <= DANGER) return '#FF5A5F';
    if (p <= WARN) return '#FFB547';
    return '#F2F2F2';
  }

  function textColor(p) {
    if (p <= DANGER) return '#FF7B7F';
    if (p <= WARN) return '#FFB547';
    return '#F2F2F2';
  }

  /** n segments; a segment stays lit while the remaining amount covers its middle. */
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

  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  /** Clock time a reset happens at: "14:12", or "내일 01:12" when it is after midnight. */
  function clock(ms, now) {
    if (!ms) return '';
    const d = new Date(ms);
    const t = pad(d.getHours()) + ':' + pad(d.getMinutes());
    if (sameDay(d, new Date(now))) return t;
    const tomorrow = new Date(now); tomorrow.setDate(tomorrow.getDate() + 1);
    return (sameDay(d, tomorrow) ? '내일 ' : pad(d.getMonth() + 1) + '/' + pad(d.getDate()) + ' ') + t;
  }

  /** Monday 00:00 of the week that contains ms. */
  function weekStart(ms) {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.getTime();
  }

  /** Weekly reset as "이번 주 수 09:00" / "다음 주 월 09:00" (weeks start on Monday). short drops the week word. */
  function weekday(ms, now, short) {
    if (!ms) return '';
    const d = new Date(ms);
    const t = DAYS[d.getDay()] + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    if (short) return t;
    const weeks = Math.round((weekStart(ms) - weekStart(now)) / (7 * 86400000));
    if (weeks === 0) return '이번 주 ' + t;
    if (weeks === 1) return '다음 주 ' + t;
    return dateShort(ms);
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

  root.Fmt = { OFF, fillColor, textColor, ticks, untilShort, dateShort, clock, weekday, ago, agoKo, esc, round };
})(window);
