---
name: marathi-legal-glossary
description: Fixed English↔Marathi legal term pairs and transliteration rules for Marathi and bilingual drafts. Use when writing or checking Marathi templates or UI text.
---
# Marathi legal glossary

Use these exact terms; do not let an LLM choose synonyms. Terms marked † need advocate confirmation.

| English | मराठी |
|---|---|
| Plaintiff | वादी |
| Defendant | प्रतिवादी |
| Suit | दावा |
| Plaint | दावा अर्ज / वादपत्र † |
| Summary suit | संक्षिप्त दावा † |
| Commercial suit | वाणिज्यिक दावा † |
| Court | न्यायालय |
| Civil Judge (Senior Division) | दिवाणी न्यायाधीश (वरिष्ठ स्तर) |
| Civil Judge (Junior Division) | दिवाणी न्यायाधीश (कनिष्ठ स्तर) |
| Advocate | वकील / अधिवक्ता |
| Vakalatnama | वकीलपत्र |
| Affidavit | प्रतिज्ञापत्र |
| Verification | सत्यापन |
| Borrower | कर्जदार |
| Guarantor | जामीनदार |
| Loan | कर्ज |
| Interest | व्याज |
| Outstanding amount | थकबाकी रक्कम |
| Demand notice | मागणी नोटीस |
| Cause of action | दाव्याचे कारण |
| Jurisdiction | अधिकारक्षेत्र |
| Court fee | न्यायालय शुल्क / कोर्ट फी |
| Prayer | विनंती |
| Decree | हुकूमनामा |
| Costs | खर्च |
| Mediation | मध्यस्थी |
| Statement of account | खाते उतारा |
| Sanction letter | मंजुरी पत्र |
| Statement of truth | सत्यतेचे निवेदन † |
| Exhibit no. (court's mark) | निशाणी क्र. |
| Annexure | जोडपत्र † |
| Special Summary Suit | विशेष संक्षिप्त दावा † |
| Special Civil Suit / Regular Civil Suit | विशेष दिवाणी दावा / नियमित दिवाणी दावा |
| NIL (amount) | निरंक |
| Jointly and severally | संयुक्तपणे व वैयक्तिकरीत्या |
| With monthly rests | मासिक चक्रवाढ पद्धतीने † |
| Non-starter (Sec 12A) | सुरूच होऊ शकली नाही (Non-Starter) † |
| Authorised officer | प्राधिकृत अधिकारी |
| Limitation | मुदत |

All words still to be confirmed, with the alternatives: `docs/marathi-words-to-confirm.md`.
Marathi papers: `marathi.ts` (shared), `demandNoticeMr.ts`, `plaintMr.ts`, `vakalatnamaAffidavitMr.ts`. Each opens with a `[[LEGAL_REVIEW]]` line until an advocate approves the wording; only the English papers go into the e-filing bundle and only the English plaint moves the case.
UI text: `apps/web/src/lib/i18n*.ts` (`i18n.test.ts` fails when a screen text or an action message has no Marathi).

## Rules
- Unicode only (no legacy fonts like Shree-Lipi/Kruti Dev). Font: Noto Serif Devanagari, 14 pt.
- Personal names: keep as in bank records; transliterate to Devanagari only when the bank record has it, else keep Roman script.
- Numbers: use Western digits (0–9) for amounts and dates unless the court requires Devanagari digits †. Papers written in Marathi use Devanagari digits (owner, 11 Nov 2026).
- Amount in words: generate in code (Indian system: लाख, कोटी), not by LLM.
