let sanskritDatabase = {};
let pratyayaDB = {};
let searchDebounceTimer = null;

// ==================================================
// 1. वर्ण संयोजन और सन्धि (Halant + Vowel Joiner & Sandhi)
// ==================================================
function joinSanskrit(text) {
    if (!text) return "";
    const vowelMap = {
        '्अ': '', '्आ': 'ा', '्इ': 'ि', '्ई': 'ी',
        '्उ': 'ु', '्ऊ': 'ू', '्ऋ': 'ृ', '्ए': 'े',
        '्ऐ': 'ै', '्ओ': 'ो', '्औ': 'ौ'
    };
    for (let [key, val] of Object.entries(vowelMap)) {
        text = text.split(key).join(val);
    }
    return text;
}

function autoGuna(d) {
    if (!d) return d;
    if (d.endsWith('ि') || d.endsWith('ी')) return d.slice(0, -1) + 'े';
    if (d.endsWith('ु') || d.endsWith('ू')) return d.slice(0, -1) + 'ो';
    if (d.endsWith('ृ') || d.endsWith('ॄ')) return d.slice(0, -1) + 'र्';
    if (d.endsWith('्')) {
        return d
            .replace(/ि([क-ह]्)$/, 'े$1')
            .replace(/ु([क-ह]्)$/, 'ो$1')
            .replace(/ृ([क-ह]्)$/, 'र्$1');
    }
    return d;
}

function autoVriddhi(d) {
    if (!d) return d;
    if (d.endsWith('ि') || d.endsWith('ी')) return d.slice(0, -1) + 'ै';
    if (d.endsWith('ु') || d.endsWith('ू')) return d.slice(0, -1) + 'ौ';
    if (d.endsWith('ृ') || d.endsWith('ॄ')) return d.slice(0, -1) + 'ार्';
    if (d.endsWith('्') && !d.match(/[ािीुूृेैोौ][क-ह]्$/) && !d.match(/[क-ह]्[क-ह]्$/)) {
        return d.replace(/([क-ह])([क-ह]्)$/, '$1ा$2');
    }
    if (d.endsWith('्')) {
        return d
            .replace(/ि([क-ह]्)$/, 'ै$1')
            .replace(/ु([क-ह]्)$/, 'ौ$1')
            .replace(/ृ([क-ह]्)$/, 'ार्$1');
    }
    return d;
}

function applySandhi(word1, word2) {
    if (!word1) return word2 || "";
    if (!word2) return word1 || "";

    let w1 = word1.slice(0, -1);
    let lastChar = word1.slice(-1);
    let firstChar = word2.charAt(0);
    let w2 = word2.slice(1);

    const vowels = ['अ', 'आ', 'इ', 'ई', 'उ', 'ऊ', 'ऋ', 'ए', 'ऐ', 'ओ', 'औ'];
    const consonantsWithImplicitA = "कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह";

    let isVowel = vowels.includes(firstChar);
    let isConsonantWithImplicitA = consonantsWithImplicitA.includes(lastChar);

    if (isConsonantWithImplicitA) {
        if (firstChar === 'अ' || firstChar === 'आ') return w1 + lastChar + 'ा' + w2;
        if (firstChar === 'इ' || firstChar === 'ई') return w1 + lastChar + 'े' + w2;
        if (firstChar === 'उ' || firstChar === 'ऊ') return w1 + lastChar + 'ो' + w2;
        if (firstChar === 'ऋ') return w1 + lastChar + 'र्' + w2;
        if (firstChar === 'ए' || firstChar === 'ऐ') return w1 + lastChar + 'ै' + w2;
        if (firstChar === 'ओ' || firstChar === 'औ') return w1 + lastChar + 'ौ' + w2;
    }

    // ६.१.७७ इको यणचि
    if ((lastChar === 'ि' || lastChar === 'ी') && isVowel) return w1 + '्' + joinSanskrit('य्' + firstChar) + w2;
    if ((lastChar === 'ु' || lastChar === 'ू') && isVowel) return w1 + '्' + joinSanskrit('व्' + firstChar) + w2;
    if ((lastChar === 'ृ' || lastChar === 'ॄ') && isVowel) return w1 + '्' + joinSanskrit('र्' + firstChar) + w2;

    // अयादि सन्धि
    if (lastChar === 'े' && isVowel) return w1 + joinSanskrit('य्' + firstChar) + w2;
    if (lastChar === 'ै' && isVowel) return w1 + joinSanskrit('ाय्' + firstChar) + w2;
    if (lastChar === 'ो' && isVowel) return w1 + joinSanskrit('व्' + firstChar) + w2;
    if (lastChar === 'ौ' && isVowel) return w1 + joinSanskrit('ाव्' + firstChar) + w2;

    // अनुस्वार सन्धि
    if (lastChar === 'म्' && !isVowel) return w1 + 'ं' + firstChar + w2;

    // श्चुत्व / ष्टुत्व / खरि च आदि सामान्य संयोजन
    if (lastChar === 'श्' && firstChar === 'त') return w1 + 'ष्ट' + w2;
    if (lastChar === 'च्' && firstChar === 'त') return w1 + 'क्त' + w2;
    if (lastChar === 'ज्' && firstChar === 'त') return w1 + 'क्त' + w2;

    return word1 + word2;
}

// ==================================================
// 2. डेटाबेस लोडिंग (Concurrent JSON loading + Cache)
// ==================================================
function getFallbackDatabase() {
    return {
        upasargas: [
            { id: "प्र", label: "प्र (प्रकर्ष / आगे)" },
            { id: "परा", label: "परा (विपरीत / पीछे)" },
            { id: "सम्", label: "सम् (अच्छी तरह / साथ)" },
            { id: "अनु", label: "अनु (पीछे / अनुसार)" },
            { id: "वि", label: "वि (विशेष / भिन्न)" },
            { id: "आङ्", label: "आङ् (तक / ओर)" }
        ],
        dhatus: {
            "कृ": { label: "कृ (करना - डुकृञ्)", clean: "कृ", guna: "कर्", vriddhi: "कार्", anubandha: "डु, ञ्", isSet: false },
            "पठ्": { label: "पठ् (पढ़ना)", clean: "पठ्", guna: "पठ्", vriddhi: "पाठ्", anubandha: "none", isSet: true },
            "गम्": { label: "गम् (जाना - गमॢ)", clean: "गम्", guna: "गम्", vriddhi: "गाम्", anubandha: "ॢ", isSet: false },
            "भू": { label: "भू (होना - भू सत्तायाम्)", clean: "भू", guna: "भो", vriddhi: "भौ", anubandha: "none", isSet: true },
            "ज्ञा": { label: "ज्ञा (जानना - ज्ञा अवबोधने)", clean: "ज्ञा", guna: "ज्ञा", vriddhi: "ज्ञा", anubandha: "none", isSet: false }
        },
        pratyayaDB: {
            "तव्यत्": { real: "तव्य", type: "tavit", lopa: "त् इत् संज्ञा व लोप", gender: "m" },
            "क्त्वा": { real: "त्वा", type: "kit", lopa: "क् इत् संज्ञा व लोप", gender: "" },
            "ल्यप्": { real: "य", type: "kit", lopa: "ल् तथा प् का लोप", gender: "" },
            "तुमुन्": { real: "तुम्", type: "tumun", lopa: "उ तथा न् का लोप", gender: "" },
            "ल्युट्": { real: "अन", type: "ngit", lopa: "ल् तथा ट् का लोप", gender: "n" }
        },
        samjnaSutras: [
            { id: "1.1.1", name: "वृद्धिरादैच्", desc: "आ, ऐ, औ — इन तीन वर्णों की वृद्धि संज्ञा होती है।" },
            { id: "1.1.2", name: "अदेङ् गुणः", desc: "अ, ए, ओ — इन तीन वर्णों की गुण संज्ञा होती है।" }
        ],
        examples: [
            { ex: "कर्तव्यः (कृ + तव्यत्)", sutra: "1.1.2" },
            { ex: "प्रकृत्य (प्र + कृ + ल्यप्)", sutra: "1.1.1" }
        ]
    };
}

async function loadDatabase() {
    try {
        const timestamp = new Date().getTime();
        const [dhatusRes, sutrasRes, examplesRes, pratyayasRes] = await Promise.all([
            fetch(`dhatus.json?v=${timestamp}`),
            fetch(`sutras.json?v=${timestamp}`),
            fetch(`examples.json?v=${timestamp}`),
            fetch(`pratyayas.json?v=${timestamp}`)
        ]);

        if (!dhatusRes.ok || !sutrasRes.ok || !examplesRes.ok || !pratyayasRes.ok) {
            throw new Error("One or more JSON files could not be fetched.");
        }

        const [dhatusData, sutrasData, examplesData, pratyayasData] = await Promise.all([
            dhatusRes.json(),
            sutrasRes.json(),
            examplesRes.json(),
            pratyayasRes.json()
        ]);

        sanskritDatabase = { ...dhatusData, ...sutrasData, ...examplesData };
        pratyayaDB = pratyayasData.pratyayaDB || {};

        try {
            localStorage.setItem("sanskritEngineCache", JSON.stringify({ sanskritDatabase, pratyayaDB }));
        } catch (_) {}

        initializeUI();
    } catch (error) {
        console.warn("JSON load fallback triggered:", error);
        const cached = localStorage.getItem("sanskritEngineCache");
        if (cached) {
            const parsed = JSON.parse(cached);
            sanskritDatabase = parsed.sanskritDatabase || {};
            pratyayaDB = parsed.pratyayaDB || {};
        } else {
            const fallback = getFallbackDatabase();
            const { pratyayaDB: fbPrat, ...fbSanskrit } = fallback;
            sanskritDatabase = fbSanskrit;
            pratyayaDB = fbPrat;
        }
        initializeUI();
    }
}

function initializeUI() {
    const upaList = document.getElementById("upaList");
    if (upaList && Array.isArray(sanskritDatabase.upasargas)) {
        upaList.innerHTML = '<option value="">कोई उपसर्ग नहीं</option>';
        sanskritDatabase.upasargas.forEach(u => {
            if (u.id !== "") {
                upaList.insertAdjacentHTML('beforeend', `<option value="${u.id}">${u.label}</option>`);
            }
        });
    }

    const dhatuList = document.getElementById("dhatuList");
    if (dhatuList && sanskritDatabase.dhatus) {
        dhatuList.innerHTML = '<option value="">धातु चुनें...</option>';
        Object.keys(sanskritDatabase.dhatus).forEach(key => {
            dhatuList.insertAdjacentHTML('beforeend', `<option value="${key}">${sanskritDatabase.dhatus[key].label}</option>`);
        });
    }

    const pratList = document.getElementById("pratList");
    if (pratList && pratyayaDB) {
        pratList.innerHTML = '<option value="">प्रत्यय चुनें...</option>';
        Object.keys(pratyayaDB).forEach(key => {
            pratList.insertAdjacentHTML('beforeend', `<option value="${key}">${key}</option>`);
        });
    }

    const dropdownContainer = document.getElementById("sutraDropdown");
    if (dropdownContainer) {
        dropdownContainer.innerHTML = "";
        const padaConfig = [
            { key: 'samjnaSutras', color: '#10b981' }, { key: 'pada_1_2', color: '#3b82f6' },
            { key: 'pada_1_3', color: '#ec4899' }, { key: 'pada_1_4', color: '#eab308' },
            { key: 'pada_2_1', color: '#b91c1c' }, { key: 'pada_2_2', color: '#f97316' },
            { key: 'pada_2_3', color: '#d946ef' }, { key: 'pada_2_4', color: '#06b6d4' },
            { key: 'pada_3_1', color: '#8b5cf6' }, { key: 'pada_3_2', color: '#14b8a6' },
            { key: 'pada_3_3', color: '#6366f1' }, { key: 'pada_3_4', color: '#dc2626' },
            { key: 'pada_4_1', color: '#f472b6' }, { key: 'pada_4_2', color: '#9333ea' },
            { key: 'pada_4_3', color: '#e11d48' }, { key: 'pada_4_4', color: '#10b981' },
            { key: 'pada_5_1', color: '#4f46e5' }, { key: 'pada_5_2', color: '#ea580c' },
            { key: 'pada_5_3', color: '#14b8a6' }, { key: 'pada_5_4', color: '#0ea5e9' },
            { key: 'pada_6_1', color: '#78350f' }, { key: 'pada_6_2', color: '#475569' },
            { key: 'pada_6_3', color: '#3b82f6' }, { key: 'pada_6_4', color: '#f59e0b' },
            { key: 'pada_7_1', color: '#8b5cf6' }, { key: 'pada_7_2', color: '#db2777' },
            { key: 'pada_7_3', color: '#0284c7' }, { key: 'pada_7_4', color: '#84cc16' },
            { key: 'pada_8_1', color: '#dc2626' }, { key: 'pada_8_2', color: '#f97316' },
            { key: 'pada_8_3', color: '#eab308' }, { key: 'pada_8_4', color: '#ec4899' }
        ];

        padaConfig.forEach(config => {
            if (Array.isArray(sanskritDatabase[config.key])) {
                sanskritDatabase[config.key].forEach(s => {
                    dropdownContainer.insertAdjacentHTML(
                        'beforeend',
                        `<div class="sutra-item" style="border-left: 3px solid ${config.color};">
                            <div class="sutra-header sanskrit-text" onclick="toggleAccordion(event, this)">[${s.id}] ${s.name} <i class="fa-solid fa-chevron-down"></i></div>
                            <div class="sutra-desc sanskrit-text"><br>${s.desc}<br><br></div>
                        </div>`
                    );
                });
            }
        });
    }

    bindEnterKeyShortcuts();
}

function bindEnterKeyShortcuts() {
    ['upasarga', 'dhatu', 'pratyaya'].forEach(id => {
        const el = document.getElementById(id);
        if (el && !el.dataset.enterBound) {
            el.dataset.enterBound = "true";
            el.addEventListener("keydown", function (e) {
                if (e.key === "Enter") {
                    e.preventDefault();
                    if (typeof handleGenerate === "function") handleGenerate();
                    else generateKridanta();
                }
            });
        }
    });
}

window.addEventListener("DOMContentLoaded", loadDatabase);

// ==================================================
// 3. DYNAMIC PANINIAN ENGINE
// ==================================================
function generateKridanta() {
    const upa = document.getElementById("upasarga").value.trim();
    const dhatuStr = document.getElementById("dhatu").value.trim();
    const rawPratStr = document.getElementById("pratyaya").value.trim().replace(/\s+/g, '');

    if (!dhatuStr || !rawPratStr) {
        alert("कृपया कम से कम एक धातु और प्रत्यय टाइप करें!");
        return;
    }

    const steps = [];
    let baseForm = "";
    let finalForm = "";

    steps.push(`<b>शुरुआत:</b> ${upa ? upa + ' + ' : ''}${dhatuStr} + ${rawPratStr}`);

    let pratStr = rawPratStr;
    if (pratStr === "क्त्वा" && upa !== "") {
        steps.push(`उपसर्ग होने के कारण 'समासेऽनञ्पूर्वे क्त्वो ल्यप्' (७.१.३७) से 'क्त्वा' को 'ल्यप्' आदेश हुआ।`);
        pratStr = "ल्यप्";
    }

    let dhatuData = sanskritDatabase.dhatus ? sanskritDatabase.dhatus[dhatuStr] : null;
    let activeDhatu = dhatuStr;

    if (!dhatuData) {
        steps.push(`<i>(नोट: धातु कस्टम है, सिस्टम सामान्य उपधा नियमों से काम कर रहा है)</i>`);
        dhatuData = {
            isSet: true,
            guna: autoGuna(dhatuStr),
            vriddhi: autoVriddhi(dhatuStr),
            clean: dhatuStr
        };
    } else {
        activeDhatu = dhatuData.clean || dhatuStr;
        if (dhatuData.anubandha && dhatuData.anubandha !== "none") {
            steps.push(`<b>इत्-संज्ञा व लोप:</b> 'आदिर्ञिटुडवः/हलन्त्यम्' आदि से <b>${dhatuData.anubandha}</b> का लोप हुआ। शेष धातु: <b>${activeDhatu}</b>`);
        }
    }

    let pratData = pratyayaDB[pratStr];
    if (!pratData) {
        steps.push(`<i>(नोट: प्रत्यय डेटाबेस में नहीं है, सिस्टम सामान्य रूप से जोड़ रहा है)</i>`);
        pratData = { real: pratStr, type: "akit", lopa: "अज्ञात" };
    } else {
        steps.push(`<b>इत्-लोप:</b> ${pratData.lopa}। शेष बचा: <b>${pratData.real}</b>`);
    }

    let activePratyaya = pratData.real;

    if (pratData.type === "kit" || pratData.type === "ngit" || pratData.type === "git") {
        steps.push(`<b>गुण/वृद्धि निषेध:</b> प्रत्यय कित्/ङित्/गित् है, अतः 'क्ङिति च (१.१.५)' से गुण/वृद्धि निषिद्ध।`);
    } else if (pratData.type === "nnit" || pratData.type === "nit") {
        activeDhatu = dhatuData.vriddhi || autoVriddhi(activeDhatu);
        steps.push(`<b>वृद्धि:</b> प्रत्यय ञित्/णित् होने से 'अचो ञ्णिति/अत उपधायाः' से धातु को वृद्धि -> <b>${activeDhatu}</b>`);
    } else {
        activeDhatu = dhatuData.guna || autoGuna(activeDhatu);
        steps.push(`<b>गुण:</b> 'सार्वधातुकार्धधातुकयोः' से धातु को गुण हुआ -> <b>${activeDhatu}</b>`);
    }

    if (pratData.kutva || pratData.type === "ghit") {
        if (activeDhatu.endsWith('च्') || activeDhatu.endsWith('ज्')) {
            activeDhatu = activeDhatu.replace(/च्$/, 'क्').replace(/ज्$/, 'ग्');
            steps.push(`<b>कुत्व:</b> 'चजोः कु घिण्ण्यतोः' से 'च्/ज्' के स्थान पर 'क्/ग्' हुआ -> <b>${activeDhatu}</b>`);
        }
    }

    if (pratData.type === "dit") {
        activeDhatu = activeDhatu.replace(/[अाइईउऊऋएऐओऔ][क-ह]्?$/, '');
        steps.push(`<b>टि-लोप:</b> डित् प्रत्यय परे होने से 'टेः' (६.४.१४३) से अन्त्य भाग का लोप -> <b>${activeDhatu}</b>`);
    }

    if (pratStr === "ल्यप्") {
        const shortVowels = ["अ", "इ", "उ", "ऋ", "ि", "ु", "ृ"];
        if (shortVowels.includes(activeDhatu.slice(-1))) {
            activePratyaya = "त्य";
            steps.push(`<b>तुक् आगम:</b> धातु ह्रस्वान्त है, अतः 'ह्रस्वस्य पिति कृति तुक्' से 'त्' जुड़ा।`);
        }
    }

    if ((activeDhatu.endsWith("म्") || activeDhatu.endsWith("न्")) && (pratData.type === "kit" || pratData.type === "ngit")) {
        activeDhatu = activeDhatu.slice(0, -1);
        steps.push(`<b>अनुनासिक लोप:</b> 'अनुदात्तोपदेश...' (६.४.३७) से म्/न् का लोप हुआ -> <b>${activeDhatu}</b>`);
    }

    const isValadi = !['अ', 'आ', 'इ', 'ई', 'उ', 'ऊ', 'ए', 'ऐ', 'ओ', 'औ', 'य'].includes(activePratyaya.charAt(0));
    let itAgama = false;
    if (dhatuData.isSet && isValadi && pratStr !== "ल्यप्") {
        itAgama = true;
        steps.push(`<b>इट्-आगम:</b> धातु 'सेट्' है और प्रत्यय वलादि है, अतः 'आर्धधातुकस्येड् वलादेः' (७.२.३५) से 'इ' का आगम हुआ।`);
    }

    baseForm = itAgama
        ? applySandhi(activeDhatu, "इ" + activePratyaya)
        : applySandhi(activeDhatu, activePratyaya);

    if (baseForm.includes("म्त") || baseForm.includes("म्त्व")) {
        baseForm = baseForm.replace("म्त", "न्त").replace("म्त्व", "न्त्व");
        steps.push(`<b>परसवर्ण:</b> 'अनुस्वारस्य ययि परसवर्णः' से 'म्' को 'न्' हुआ।`);
    }

    const joinedForm = joinSanskrit(baseForm);
    if (baseForm !== joinedForm) {
        steps.push(`<b>वर्ण संयोजन:</b> स्वर और व्यंजन मिलकर पूर्ण पद बने -> <b>${joinedForm}</b>`);
        baseForm = joinedForm;
    }

    if (pratData.gender === "m") {
        baseForm = baseForm + "ः";
        steps.push(`<b>सुप्-विभक्ति:</b> पुँल्लिङ्ग प्रथमा एकवचन 'सु' का विसर्ग (ः) हुआ -> <b>${baseForm}</b>`);
    } else if (pratData.gender === "n") {
        baseForm = baseForm + "म्";
        steps.push(`<b>सुप्-विभक्ति:</b> नपुंसकलिङ्ग में 'सु' को 'अम्' हुआ -> <b>${baseForm}</b>`);
    } else if (pratData.gender === "f") {
        baseForm = baseForm + "ः";
        steps.push(`<b>सुप्-विभक्ति:</b> स्त्रीलिङ्ग प्रथमा एकवचन 'सु' का विसर्ग (ः) हुआ -> <b>${baseForm}</b>`);
    }

    if (upa !== "") {
        const uBase = upa === "आङ्" ? "आ" : upa;
        steps.push(`<b>उपसर्ग योग:</b> '${uBase}' का '${baseForm}' के साथ योग।`);
        finalForm = joinSanskrit(applySandhi(uBase, baseForm));
        if (finalForm !== uBase + baseForm) {
            steps.push(`<b>सन्धि:</b> पाणिनीय सन्धि नियमों से शब्द बना -> <b>${finalForm}</b>`);
        }
    } else {
        finalForm = baseForm;
    }

    steps.push(`<b>सिद्ध रूप:</b> <span style="color:#ec4899; font-size:1.2em;">${finalForm}</span>`);

    document.getElementById("finalOutput").innerText = finalForm;
    const stepsHtml = steps.map((s, index) =>
        `<li class="step-item">
            <div style="background:#3b82f6; color:white; width:28px; height:28px; border-radius:50%; display:flex; align-items:center; justify-content:center; flex-shrink:0; font-weight:bold; font-size:14px;">${index + 1}</div>
            <div>${s}</div>
        </li>`
    ).join("");
    document.getElementById("prakriyaSteps").innerHTML = stepsHtml;

    const resultSection = document.getElementById("resultSection");
    resultSection.style.display = "block";
    resultSection.classList.add("active");
    document.getElementById("prakriyaBox").classList.remove("show");

    setTimeout(() => {
        resultSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 100);
}

// ==================================================
// 4. UI INTERACTION & SEARCH HELPERS
// ==================================================
function togglePrakriya() {
    document.getElementById("prakriyaBox").classList.toggle("show");
}

function toggleMobileMenu() {
    const nav = document.getElementById("nav-menu");
    const icon = document.getElementById("menu-icon");
    nav.classList.toggle("active");
    if (nav.classList.contains("active")) {
        icon.classList.replace("fa-bars", "fa-xmark");
        document.body.style.overflow = "hidden";
    } else {
        icon.classList.replace("fa-xmark", "fa-bars");
        document.body.style.overflow = "auto";
    }
}

function closeMobileMenu() {
    if (window.innerWidth <= 768) toggleMobileMenu();
}

function toggleSutraDropdown(event) {
    event.stopPropagation();
    document.getElementById("sutraDropdown").classList.toggle("show");
}

function toggleAccordion(event, element) {
    event.stopPropagation();
    element.parentElement.classList.toggle("active");
}

window.addEventListener("click", function (event) {
    if (!event.target.closest('.nav-dropdown')) {
        document.querySelectorAll(".dropdown-content.show").forEach(el => el.classList.remove('show'));
    }
    const searchModal = document.getElementById("searchModal");
    if (searchModal && event.target === searchModal) {
        closeSearchModal();
    }
    const historyModal = document.getElementById("historyModal");
    if (historyModal && event.target === historyModal && typeof closeHistoryModal === "function") {
        closeHistoryModal();
    }
});

function toggleDark() {
    document.body.classList.toggle("dark");
    document.body.classList.toggle("dark-mode");
    const icon = document.getElementById("theme-icon");
    if (icon) {
        const isDark = document.body.classList.contains("dark") || document.body.classList.contains("dark-mode");
        icon.classList.replace(isDark ? "fa-moon" : "fa-sun", isDark ? "fa-sun" : "fa-moon");
    }
    closeMobileMenu();
}

function openSearchModal() {
    document.getElementById("searchModal").style.display = "block";
    setTimeout(() => document.getElementById("searchInput").focus(), 50);
}

function closeSearchModal() {
    document.getElementById("searchModal").style.display = "none";
    document.getElementById("searchInput").value = "";
    document.getElementById("searchResults").innerHTML = "";
}

function getAllSutras() {
    const allArrays = [
        'samjnaSutras', 'pada_1_2', 'pada_1_3', 'pada_1_4', 'pada_2_1', 'pada_2_2', 'pada_2_3', 'pada_2_4',
        'pada_3_1', 'pada_3_2', 'pada_3_3', 'pada_3_4', 'pada_4_1', 'pada_4_2', 'pada_4_3', 'pada_4_4',
        'pada_5_1', 'pada_5_2', 'pada_5_3', 'pada_5_4', 'pada_6_1', 'pada_6_2', 'pada_6_3', 'pada_6_4',
        'pada_7_1', 'pada_7_2', 'pada_7_3', 'pada_7_4', 'pada_8_1', 'pada_8_2', 'pada_8_3', 'pada_8_4'
    ];
    let list = [];
    allArrays.forEach(name => {
        if (Array.isArray(sanskritDatabase[name])) list = list.concat(sanskritDatabase[name]);
    });
    return list;
}

function getSutraDetails(sutraId) {
    const found = getAllSutras().find(s => s.id === sutraId);
    return found || { name: "अज्ञात सूत्र", desc: "विवरण उपलब्ध नहीं" };
}

function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function performSearch() {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
        const query = document.getElementById("searchInput").value.trim();
        const resultsDiv = document.getElementById("searchResults");

        if (!query) {
            resultsDiv.innerHTML = "";
            return;
        }

        const safeRegex = new RegExp(escapeRegExp(query), 'gi');
        const highlight = (txt) => String(txt || "").replace(
            safeRegex,
            `<span style="background-color:#fef08a; color:#111827; border-radius:3px; padding:0 3px;">$&</span>`
        );

        let htmlOutput = "";

        if (Array.isArray(sanskritDatabase.examples)) {
            const matchedExamples = sanskritDatabase.examples.filter(
                item => (item.ex && item.ex.includes(query)) || (item.sutra && item.sutra.includes(query))
            );
            matchedExamples.forEach(match => {
                const sutraInfo = getSutraDetails(match.sutra);
                htmlOutput += `
                    <div class="result-card">
                        <div class="ex-text sanskrit-text">${highlight(match.ex)}</div>
                        <div class="su-text sanskrit-text"><b>सूत्र:</b> [${highlight(match.sutra)}] ${highlight(sutraInfo.name)}</div>
                        <div class="desc-text sanskrit-text">${sutraInfo.desc}</div>
                    </div>`;
            });
        }

        const matchedSutras = getAllSutras().filter(
            s => (s.id && s.id.includes(query)) || (s.name && s.name.includes(query)) || (s.desc && s.desc.includes(query))
        ).slice(0, 15);

        matchedSutras.forEach(s => {
            htmlOutput += `
                <div class="result-card">
                    <div class="su-text sanskrit-text"><b>सूत्र:</b> [${highlight(s.id)}] ${highlight(s.name)}</div>
                    <div class="desc-text sanskrit-text">${highlight(s.desc)}</div>
                </div>`;
        });

        if (!htmlOutput) {
            resultsDiv.innerHTML = `<p style="color:#ef4444; text-align:center; margin-top:20px;">कोई परिणाम नहीं मिला।</p>`;
            return;
        }

        resultsDiv.innerHTML = htmlOutput;
    }, 120);
}

function downloadPrakriyaText() {
    const word = document.getElementById("finalOutput")?.innerText.trim();
    const stepItems = Array.from(document.querySelectorAll("#prakriyaSteps .step-item"));
    if (!word || stepItems.length === 0) return;

    const lines = stepItems.map((li, idx) => `${idx + 1}. ${li.innerText.replace(/\s+/g, ' ').trim()}`);
    const content = `सिद्ध शब्द: ${word}\n\nपाणिनीय सिद्धि प्रक्रिया:\n${lines.join('\n')}`;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${word}_prakriya.txt`;
    a.click();
    URL.revokeObjectURL(url);
}
