/* OfferFlow status rules shared by GitHub Actions and the browser. */
(function () {
  "use strict";
  const chinaDay = (value = new Date()) => {
    const d = new Date(value);
    return Number.isFinite(d.getTime()) ? new Date(d.getTime() + 8 * 3600000).toISOString().slice(0, 10) : "";
  };
  const normalizeStatus = (status) => ["open", "soon", "closed", "expired"].includes(status) ? status : "unknown";
  function expiry(o, day = chinaDay()) {
    if (o.status === "expired") return true;
    const exact = String(o.deadline || "").trim();
    if (/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(exact)) {
      const d = exact.slice(0, 10);
      const parsed = new Date(d + "T00:00:00Z");
      if (Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === d) return d < day;
    }
    // Only unambiguous recorded deadline months; do not guess a specific day or parse prose.
    const month = String(o.deadlineNote || "").trim().match(/^(\d{4})年(0?[1-9]|1[0-2])月[，,]?\s*具体日期未公布[。.]?$/);
    return !!month && month[1] + "-" + month[2].padStart(2, "0") < day.slice(0, 7);
  }
  function status(o, day) {
    return o.status === "closed" ? "closed" : expiry(o, day) ? "expired" : normalizeStatus(o.status);
  }
  const recommendable = (o, day) => status(o, day) === "open";
  const verifiedDate = (o) => typeof o.lastVerifiedAt === "string" && /^\d{4}-\d{2}-\d{2}T/.test(o.lastVerifiedAt)
    && Number.isFinite(Date.parse(o.lastVerifiedAt)) ? o.lastVerifiedAt : "";
  const officialVerified = (o) => ["official_jd_verified", "official_open_verified"].includes(o.verificationStatus)
    ? verifiedDate(o) : "";
  const keyOf = (o) => [o.company, o.post].map((v) => String(v || "").trim()).join("|");
  const rules = { chinaDay, normalizeStatus, status, recommendable, verifiedDate, officialVerified, keyOf };
  if (typeof module !== "undefined" && module.exports) module.exports = rules;
  else globalThis.OfferFlowOpeningPolicy = rules;
}());
