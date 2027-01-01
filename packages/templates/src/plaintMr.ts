import { rupeesInWordsMr, type Paise } from "@civil-suits/domain";
import { bankersBooksAct } from "./bankersBooks";
import { isCommercialSuit } from "./caption";
import { BLANK, formatDateDot, pctBps } from "./format";
import { captionMr, capacityMr, designationMr, digitsMr, facilityName, joinVa, nameMr, placeMr, reviewLineMr, rsMr } from "./marathi";
import type { Block, DocModel } from "./model";
import type { Facility, PlaintInput } from "./plaint";

const rsWords = (paise: Paise) => `${rsMr(paise)} (अक्षरी ${rupeesInWordsMr(paise)})`;
const accounts = (fs: Facility[]) => joinVa(fs.map((f) => f.accountNo ?? BLANK));
const rates = (fs: Facility[]) => joinVa(fs.map((f) => (f.rateBps != null ? pctBps(f.rateBps) : "____%")));
const amount = (f: Facility) => (f.sanctionAmountPaise != null ? rsMr(f.sanctionAmountPaise) : `रु. ${BLANK}/-`);
const on = (iso: string | null | undefined) => (iso ? ` दिनांक ${formatDateDot(iso)} रोजी` : "");
/** The purpose is the bank's own wording, so it stands in brackets as recorded. */
const purpose = (f: Facility) => (f.purpose?.trim() ? ` (उद्देश: ${f.purpose.trim().replace(/^for\s+/i, "")})` : "");

/** Court-fee statutes named in Marathi; any other is printed in English. */
const FEE_ACT_MR: Record<string, string> = {
  "Maharashtra Court-fees Act, 1959": "महाराष्ट्र न्यायालय फी अधिनियम, 1959 (Maharashtra Court-fees Act, 1959)",
};

/**
 * Plaint in Marathi: the office's English plaint (plaint.ts), paragraph for paragraph and with
 * the same numbering, so an advocate can compare the two side by side. All amounts arrive
 * computed in code. The wording is not yet settled by an advocate: the paper opens with a
 * highlighted review line, and every paragraph that names an Act is flagged as well. Titles of
 * executed documents stay as recorded, so they match the list of documents and the annexures.
 */
export function buildPlaintMr(input: PlaintInput): DocModel {
  if (!input.facilities.length) throw new Error("At least one loan facility is required");
  const { facilities: fs, claim, officer, bank } = input;
  const commercial = isCommercialSuit(input);
  const summary = input.suitType === "summary_o37";
  const many = fs.length > 1;
  const multi = input.defendants.length > 1;
  const borrower = input.defendants[0]!;
  const borrowerName = `${nameMr(borrower)}${borrower.through ? ` (तर्फे ${capacityMr(borrower.through.capacity)} ${nameMr(borrower.through)})` : ""}`;
  const no1 = multi ? "प्रतिवादी क्र. 1" : "प्रतिवादी";
  const names = joinVa(fs.map((f) => facilityName(f.facilityType)));
  const asOn = formatDateDot(input.claimAsOn);
  const place = placeMr(input.court.place);
  const jointly = multi ? " संयुक्तपणे व वैयक्तिकरीत्या" : "";
  const post = designationMr(officer?.designation);
  const who = officer ? officer.name.toUpperCase() : BLANK;
  const perAnnum = `${many ? "अनुक्रमे " : ""}वार्षिक ${rates(fs)} दराने`;

  let n = 0;
  const p = (text: string, legalReview = false): Block => ({ kind: "para", text: `${++n}. ${text}`, legalReview });

  const blocks: Block[] = [
    reviewLineMr("वादपत्राची"),
    ...captionMr(input),
    {
      kind: "lines",
      align: "center",
      bold: true,
      lines: [
        summary
          ? `दिवाणी प्रक्रिया संहिता, 1908 च्या आदेश 37 अन्वये ${rsMr(claim.totalPaise)} वसूल होऊन मिळण्यासाठी दावा`
          : `${rsMr(claim.totalPaise)} व्याज व खर्चासह वसूल होऊन मिळण्यासाठी दावा`,
      ],
    },
    { kind: "para", text: "वर नमूद वादी अत्यंत नम्रपणे खालीलप्रमाणे निवेदन करतात:" },
    p(
      `वादी ही बँकिंग व्यवसाय करणारी संस्था असून, इतर व्यवसायाबरोबरच विविध कारणांसाठी कर्ज देण्याचा व्यवसाय करते. वादीची शाखा ${bank.branch}${bank.address?.trim() ? `, ${bank.address.trim()}` : ""} येथे आहे. ` +
        `वादी बँकेचे ${post} ${who} यांना या दाव्यातील वस्तुस्थितीची माहिती आहे आणि वादीतर्फे या दाव्यावर सही करण्याचे, सत्यापन करण्याचे व दावा दाखल करण्याचे अधिकार त्यांना आहेत. ` +
        `प्रतिवादी यांनी वादीकडून ${names} ${many ? "या कर्ज सुविधा घेतल्या" : "ही कर्ज सुविधा घेतली"} असून, ${many ? "त्यांच्या" : "तिच्या"} परतफेडीची जबाबदारी प्रतिवादी यांच्यावर आहे.`,
    ),
  ];

  // One paragraph per facility, each followed by the documents executed for it.
  fs.forEach((f, i) => {
    const name = facilityName(f.facilityType);
    const executed = "सदर कर्ज सुविधेसाठी प्रतिवादी यांनी वादी बँकेच्या लाभात खालील कागदपत्रे सही करून दिली:";
    blocks.push(
      i === 0
        ? p(
            `${no1} यांना ${amount(f)} इतक्या आर्थिक सहाय्याची गरज होती. म्हणून त्यांनी${on(f.applicationDate)} वादी बँकेकडे ${name}${purpose(f)} मिळण्यासाठी विनंती केली. कर्ज अर्जाचा विचार करून वादीने${on(f.sanctionDate)} ${amount(f)} इतके ${name} मंजूर केले. ${executed}`,
          )
        : {
            kind: "para",
            text: `त्यानंतर प्रतिवादी यांनी${on(f.applicationDate)} वादी बँकेकडे ${amount(f)} इतक्या रकमेचे ${name}${purpose(f)} मिळण्यासाठी विनंती केली आणि वादीने ते${on(f.sanctionDate)} मंजूर केले. ${executed}`,
          },
    );
    blocks.push(
      f.documents?.length
        ? { kind: "list", style: "mr", items: f.documents.map((d) => `${d.title}${d.date ? `, दिनांक ${formatDateDot(d.date)}` : ""}.`) }
        : { kind: "para", legalReview: true, text: "या कर्ज सुविधेसाठी सही केलेल्या कर्ज व तारण कागदपत्रांची तारखांसह यादी कर्ज फाईलवरून भरावी." },
      { kind: "para", text: "त्या कागदपत्रांतील अटी व शर्ती पाळण्याचे प्रतिवादी यांनी मान्य व कबूल केले." },
    );
  });

  blocks.push(
    p(
      `सदर कागदपत्रांद्वारे प्रतिवादी यांनी ${many ? "सदर कर्ज सुविधांची" : "सदर कर्ज सुविधेची"} रक्कम मागणी होताच, ${perAnnum} व्याजासह (मासिक चक्रवाढ पद्धतीने), किंवा व्याजदरात बदल झाल्यास वादी बँक वेळोवेळी ठरवील त्या दराने, परत करण्याचे कबूल केले.`,
    ),
    p(
      `प्रतिवादी यांनी कर्ज अर्ज व प्रस्तावावर सही करून त्यातील अटी व शर्ती स्वीकारल्या आणि त्या पाळण्याचे कबूल केले. सदर कागदपत्रांद्वारे प्रतिवादी यांनी कर्जाची रक्कम मागणी होताच वर नमूद दराच्या व्याजासह परत करण्याची हमी दिली असून, ${many ? "सदर कर्ज सुविधांना" : "सदर कर्ज सुविधेला"} त्या कागदपत्रांतील अटी व शर्ती लागू आहेत.`,
    ),
    p(
      `वरील व्यवहारानुसार ${no1} यांनी वादी बँकेत कर्ज खाते क्र. ${accounts(fs)} उघडले असून, व्यवहार होतील तशा त्यात नोंदी केल्या जातात. हिशोब ठेवणे वादीवर कायद्याने बंधनकारक आहे आणि वादीने ते आपल्या व्यवसायाच्या नेहमीच्या क्रमात ठेवले आहेत. सदर ${many ? "खात्यांचा" : "खात्याचा"} खरा व प्रमाणित उतारा, बँकेच्या नोंदवह्यांच्या पुराव्यासंबंधीच्या कायद्यातील (${bankersBooksAct(input.filingDate)}) तरतुदींनुसार दिलेल्या प्रमाणपत्रासह, सोबत दाखल केला आहे.`,
      true,
    ),
    p(
      `सदर कर्ज ${many ? "खात्यांवर" : "खात्यावर"} दिनांक ${asOn} रोजी, त्या तारखेपर्यंत आकारलेल्या व्याजासह, ${rsWords(claim.principalInterestPaise)} इतकी रक्कम थकीत असून ती प्रतिवादी यांनी वादी बँकेस${jointly} देणे आहे.`,
    ),
    p(
      `प्रतिवादी यांनी कबूल केल्याप्रमाणे सदर रक्कम व्याजासह परत केली नाही. हप्ते व व्याज न भरल्यामुळे ${no1} यांचे कर्ज खाते दिनांक ${input.npaDate ? formatDateDot(input.npaDate) : BLANK} रोजी अनुत्पादक मालमत्ता (एनपीए) म्हणून वर्गीकृत करण्यात आले. परतफेडीसाठी वादीने प्रतिवादी यांच्याशी वारंवार संपर्क साधण्याचा प्रयत्न केला; परंतु प्रतिवादी यांनी प्रतिसाद दिला नाही आणि ${names} ${many ? "या सुविधांखालील" : "या सुविधेखालील"} देय रक्कम भरण्यात कसूर केली.`,
    ),
  );

  if (input.notice) {
    blocks.push(
      p(
        `वादीने आपल्या वकिलांमार्फत दिनांक ${formatDateDot(input.notice.date)} रोजीची मागणी नोटीस प्रतिवादी यांना देऊन थकबाकी रक्कम भरण्यास कळविले. नोटीस देऊनही प्रतिवादी यांनी सदर रक्कम भरली नाही.`,
      ),
    );
  }

  if (commercial) {
    const act = "वाणिज्यिक न्यायालये अधिनियम, 2015 (Commercial Courts Act, 2015) च्या कलम 12-अ";
    if (input.urgentInterimRelief) {
      blocks.push(p(`या दाव्यात तातडीचा अंतरिम आदेश मागितला आहे; ${act} खालील दावापूर्व मध्यस्थीतून सूट मिळण्याची कारणे वकिलांनी नमूद करावीत.`, true));
    } else if (input.mediation) {
      blocks.push(
        p(
          `वादीने ${act} अन्वये दावापूर्व मध्यस्थीसाठी अर्ज केला होता. सदर मध्यस्थी ${input.mediation.outcome === "failed" ? "अयशस्वी झाली" : "सुरूच होऊ शकली नाही (Non-Starter)"} असून, त्याबाबतचा दिनांक ${formatDateDot(input.mediation.reportDate)} रोजीचा अहवाल सोबत जोडला आहे.`,
          true,
        ),
      );
    } else {
      blocks.push(p(`${act} खालील मध्यस्थीचा अहवाल अजून उपलब्ध नाही; त्याशिवाय वादपत्र दाखल करू नये.`, true));
    }
  }

  const claimPara = n + 1;
  blocks.push(
    p("दाव्याच्या रकमेचा तपशील:"),
    {
      kind: "table",
      head: ["अ. क्र.", "तपशील", `दिनांक ${asOn} रोजीची एकूण थकबाकी`],
      widths: [12, 58, 30],
      rows: [
        ["", `${borrowerName} यांना दिलेली कर्ज सुविधा: ${joinVa(fs.map((f) => `${facilityName(f.facilityType)} ${amount(f)}`))}; कर्ज खाते क्र. ${accounts(fs)}`, ""],
        ["अ", `दिनांक ${asOn} रोजीची मुद्दल थकबाकी व सामान्य व्याज`, rsMr(claim.principalInterestPaise)],
        ["ब", "दंड व्याज", claim.penalPending ? "अजून ठरावयाचे आहे" : claim.penalInterestPaise ? rsMr(claim.penalInterestPaise) : "निरंक"],
        ["क", "झालेला खर्च", claim.expensesPaise ? rsMr(claim.expensesPaise) : "निरंक"],
        ["", `दिनांक ${asOn} रोजीची दाव्याची एकूण रक्कम (अ + ब + क)`, rsMr(claim.totalPaise)],
        ["", `त्यावर दिनांक ${asOn} पासून वादपत्र दाखल होईपर्यंत व त्यानंतर प्रत्यक्ष वसुली होईपर्यंत ${perAnnum} पुढील व्याज`, ""],
      ],
    },
    ...(claim.penalPending
      ? ([
          {
            kind: "para",
            legalReview: true,
            text: "दंड व्याज (ब) अजून ठरलेले नाही; एकूण रक्कम, दाव्याचे मूल्यांकन व न्यायालय शुल्क यांत ते धरलेले नाही. दाव्याच्या तपशिलात ते भरून (नसेल तर 0) वादपत्र पुन्हा तयार करावे.",
          },
        ] satisfies Block[])
      : []),
    p(
      `या दाव्याचे कारण या न्यायालयाच्या अधिकारक्षेत्रात ${place} येथे प्रथम दिनांक ${input.npaDate ? formatDateDot(input.npaDate) : BLANK} रोजी घडले, जेव्हा प्रतिवादी यांनी ${names} ${many ? "या सुविधांची" : "या सुविधेची"} परतफेड थांबविली व कर्ज ${many ? "खाती" : "खाते"} एनपीए म्हणून वर्गीकृत झाले` +
        (input.notice ? `; आणि त्यानंतर दिनांक ${formatDateDot(input.notice.date)} रोजीच्या मागणी नोटिशीप्रमाणे प्रतिवादी यांनी रक्कम न भरल्यामुळे घडले` : "") +
        ". प्रतिवादी यांनी घेतलेली रक्कम वादी बँकेस अद्याप परत केलेली नसल्याने, हा दावा दाखल होईपर्यंत दाव्याचे कारण दररोज चालू आहे.",
    ),
    p(
      `वादी व प्रतिवादी या न्यायालयाच्या अधिकारक्षेत्रात राहतात किंवा व्यवसाय करतात आणि सदर व्यवहार वादीच्या ${bank.branch} येथे, या न्यायालयाच्या प्रादेशिक अधिकारक्षेत्रात झाला आहे. म्हणून हा दावा चालविण्याचे अधिकारक्षेत्र या न्यायालयास आहे. वादीच्या मागणीस मुदतीच्या कायद्याची बाधा येत नाही आणि हा दावा कायद्याने ठरवून दिलेल्या मुदतीत दाखल केला आहे.`,
    ),
  );

  if (summary) {
    blocks.push(
      p(
        "हा दावा दिवाणी प्रक्रिया संहिता, 1908 (Code of Civil Procedure, 1908) च्या आदेश 37 अन्वये दाखल केला आहे. आदेश 37 च्या कक्षेत न येणारी कोणतीही मागणी या वादपत्रात केलेली नाही.",
        true,
      ),
    );
  }

  const feeAct = input.courtFeeAct ? (FEE_ACT_MR[input.courtFeeAct] ?? input.courtFeeAct) : null;
  const perAct = (act: string) => `${act}${/\)$/.test(act) ? "" : " या कायद्या"} अन्वये`;
  blocks.push(
    p("या दाव्याच्या विषयाबाबत प्रतिवादी यांच्याविरुद्ध इतर कोणत्याही न्यायालयात दुसरा दावा किंवा कार्यवाही दाखल केलेली नाही अथवा प्रलंबित नाही, असे वादी निवेदन करतात."),
    p(
      `वर परिच्छेद ${claimPara} मध्ये दिलेल्या तपशिलाप्रमाणे ${rsWords(claim.totalPaise)} वसूल होऊन मिळण्यासाठी वादीने हा दावा दाखल केला आहे. अधिकारक्षेत्र व न्यायालय शुल्क यांसाठी दाव्याचे मूल्यांकन ${rsMr(claim.totalPaise)} इतके केले असून, ` +
        (!feeAct
          ? "राज्यात लागू असलेल्या कायद्यानुसार देय न्यायालय शुल्क सोबत भरले आहे. (या राज्याचे न्यायालय शुल्काचे नियम अजून ठरवायचे आहेत.)"
          : input.courtFeePaise != null
            ? `त्यावर ${perAct(feeAct)} आवश्यक न्यायालय शुल्क ${rsMr(input.courtFeePaise)} सोबत भरले आहे.`
            : `त्यावर ${perAct(feeAct)} देय न्यायालय शुल्क सोबत भरले आहे. (शुल्काचा दर तपासायचा आहे.)`),
      true,
    ),
    p("आवश्यकता भासेल तेव्हा या वादपत्रातील वस्तुस्थिती व कथनांत दुरुस्ती, बदल किंवा भर घालण्याची परवानगी या न्यायालयाने द्यावी, अशी वादीची विनंती आहे."),
    p("म्हणून वादीची नम्र विनंती की:"),
    {
      kind: "list",
      style: "mr",
      items: [
        `प्रतिवादी यांच्याविरुद्ध${jointly} ${rsWords(claim.totalPaise)} तसेच त्यावर दिनांक ${asOn} पासून संपूर्ण रक्कम वसूल होईपर्यंत ${perAnnum} पुढील व्याज (मासिक चक्रवाढ पद्धतीने) वसूल होऊन मिळण्याचा निकाल व हुकूमनामा व्हावा;`,
        "या दाव्याचा संपूर्ण खर्च प्रतिवादी यांच्याकडून वादीस देवविण्यात यावा;",
        "न्यायाच्या दृष्टीने या न्यायालयास योग्य वाटतील असे इतर न्याय्य आदेश व्हावेत;",
        "आवश्यक असल्यास वादपत्रात दुरुस्ती करण्याची परवानगी वादीस मिळावी.",
      ],
    },
    { kind: "lines", lines: [`स्थळ: ${place}`, `दिनांक: __/__/${input.year}`] },
    { kind: "sign2", left: ["", "वादीचे वकील"], right: ["", "वादी"] },
  );

  if (commercial) {
    // As in English: the statement of truth is a paper of its own in the bundle, not repeated here.
    blocks.push({
      kind: "para",
      legalReview: true,
      text: "वाणिज्यिक वादांना लागू असलेल्या दिवाणी प्रक्रिया संहिता, 1908 (Code of Civil Procedure, 1908) च्या आदेश 6, नियम 15-अ अन्वये, वादीच्या प्राधिकृत अधिकाऱ्यांनी सोबत दाखल केलेल्या सत्यतेच्या निवेदनाने (Statement of Truth) या वादपत्राचे सत्यापन केले आहे.",
    });
  } else {
    blocks.push(
      { kind: "lines", align: "center", bold: true, lines: ["सत्यापन"] },
      {
          kind: "para",
          text: `मी, ${who}, ${post}, ${bank.name}, ${bank.branch}, वय: ${officer?.age ?? "____"} वर्षे, व्यवसाय: नोकरी, याद्वारे सत्यापन करीत आहे की, वरील परिच्छेद 1 ते ${n - 1} मधील मजकूर बँकेच्या नोंदींप्रमाणे आणि माझ्या माहितीप्रमाणे व समजुतीप्रमाणे खरा व बरोबर आहे आणि विनंती कायदेशीर सल्ल्यानुसार केली आहे. म्हणून दिनांक ____ माहे ______________, ${input.year} रोजी ${place} येथे ही सही करीत आहे.`,
        },
      { kind: "sign2", left: [], right: ["", "वादी"] },
    );
  }

  return {
    templateId: `plaint.${summary && commercial ? "commercial_summary" : input.suitType}.mr`,
    language: "mr",
    version: 1,
    effectiveFrom: "2027-01-02",
    legalBasis: "Marathi rendering of the office's plaint (CPC Order VII Rule 1; Order XXXVII Rule 2; Commercial Courts Act 2015 s.12A); wording pending the advocate's approval",
    title: "",
    meta: [],
    to: [],
    pageNumbers: true,
    blocks: blocks.map(digitsMr),
  };
}
