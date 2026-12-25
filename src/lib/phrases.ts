// Traductions par phrase (FR -> EN/AR) pour les modules Comptabilité, Trésorerie, Corbeille, Rapports bailleurs.
// Usage : tr("Texte en français") — renvoie le français si aucune traduction ou si la langue est FR.
type Loc = "fr" | "en" | "ar";
let current: Loc = (typeof localStorage !== "undefined" && (localStorage.getItem("gh-locale") as Loc)) || "fr";
export const setPhraseLocale = (l: Loc) => { current = l; };

import { SYSCOHADA_PHRASES } from "./phrasesSyscohada";
import { PUBLIC_PHRASES } from "./phrasesPublic";
import { SHELL_PHRASES } from "./phrasesShell";

const P: Record<string, [string, string]> = {
  ...SYSCOHADA_PHRASES,
  ...PUBLIC_PHRASES,
  ...SHELL_PHRASES,
  "Activités prévues / prochaines étapes": ["Planned activities / next steps", "الأنشطة المخطط لها / الخطوات التالية"],
  "Affichage limité à 100 lignes. Exporter en CSV pour le détail complet.": ["Limited to 100 rows. Export to CSV for full detail.", "العرض محدود بـ 100 سطر. صدّر إلى CSV للتفاصيل الكاملة."],
  "Affinez la recherche pour voir plus de comptes.": ["Refine your search to see more accounts.", "حسّن البحث لعرض المزيد من الحسابات."],
  "Ajouter": ["Add", "إضافة"],
  "Amort./Dépr.": ["Depr./Imp.", "الاستهلاك/الانخفاض"],
  "Amort./Dépréc. (XOF)": ["Depr./Imp. (XOF)", "الاستهلاك/الانخفاض (XOF)"],
  "Aucun mouvement validé.": ["No validated movement.", "لا توجد حركات مصادق عليها."],
  "Aucun à-nouveau sur cet exercice : la trésorerie d'ouverture est considérée comme nulle.": ["No opening balances for this year: opening cash is treated as zero.", "لا توجد أرصدة افتتاحية لهذه السنة: تعتبر الخزينة الافتتاحية صفراً."],
  "Aucune ligne validée à lettrer.": ["No validated line to reconcile.", "لا توجد أسطر مصادق عليها للمطابقة."],
  "Aucune prévision saisie.": ["No forecast entered.", "لم يتم إدخال أي توقعات."],
  "Aucune version enregistrée.": ["No saved version.", "لا توجد نسخ محفوظة."],
  "Aucune écriture sur cet exercice.": ["No entries for this fiscal year.", "لا توجد قيود في هذه السنة المالية."],
  "Balance": ["Trial balance", "ميزان المراجعة"],
  "Balance générale": ["General trial balance", "ميزان المراجعة العام"],
  "Bilan": ["Balance sheet", "الميزانية"],
  "Bilan — Actif": ["Balance sheet — Assets", "الميزانية — الأصول"],
  "Bilan — Passif": ["Balance sheet — Liabilities & equity", "الميزانية — الخصوم وحقوق الملكية"],
  "Brouillon": ["Draft", "مسودة"],
  "Brut": ["Gross", "الإجمالي"],
  "Brut (XOF)": ["Gross (XOF)", "الإجمالي (XOF)"],
  "Cashflow agrégé : subventions, factures, paies, BC, notes de frais": ["Aggregated cash flow: grants, invoices, payroll, POs, expense reports", "التدفق النقدي المجمع: المنح، الفواتير، الرواتب، أوامر الشراء، المصاريف"],
  "Cashflow mensuel (entrées vs sorties)": ["Monthly cash flow (inflows vs outflows)", "التدفق النقدي الشهري (المداخيل مقابل المصاريف)"],
  "Chargement…": ["Loading…", "جارٍ التحميل…"],
  "Charger": ["Load", "تحميل"],
  "Choisir une subvention": ["Choose a grant", "اختر منحة"],
  "Choisissez un compte pour afficher son fonctionnement SYSCOHADA.": ["Choose an account to see how it works under SYSCOHADA.", "اختر حساباً لعرض طريقة عمله وفق SYSCOHADA."],
  "Choisissez une subvention pour voir son historique.": ["Choose a grant to see its history.", "اختر منحة لعرض سجلها."],
  "Classe": ["Class", "الصنف"],
  "Clôturer": ["Close", "إقفال"],
  "Clôturé": ["Closed", "مُقفل"],
  "Code": ["Code", "الرمز"],
  "Code ou libellé": ["Code or label", "الرمز أو التسمية"],
  "Commentaires": ["Comments", "ملاحظات"],
  "Compte": ["Account", "الحساب"],
  "Compte (ex. 411)": ["Account (e.g. 411)", "الحساب (مثال 411)"],
  "Compte (ex. 521)": ["Account (e.g. 521)", "الحساب (مثال 521)"],
  "Compte contrepartie": ["Offset account", "الحساب المقابل"],
  "Compte de résultat": ["Income statement", "حساب النتيجة"],
  "Compte de résultat (avec soldes intermédiaires de gestion)": ["Income statement (with intermediate balances)", "حساب النتيجة (مع الأرصدة الوسيطة للتسيير)"],
  "Contenu": ["Content", "المحتوى"],
  "Contrepartie": ["Counterparty", "الطرف المقابل"],
  "Corbeille": ["Trash", "سلة المحذوفات"],
  "Crédit": ["Credit", "دائن"],
  "Date": ["Date", "التاريخ"],
  "Date prévue": ["Expected date", "التاريخ المتوقع"],
  "Difficultés rencontrées & atténuation": ["Challenges & mitigation", "الصعوبات والتخفيف منها"],
  "Débit": ["Debit", "مدين"],
  "Début": ["Start", "البداية"],
  "Fin": ["End", "النهاية"],
  "Délettrer": ["Unreconcile", "إلغاء المطابقة"],
  "Enregistrer en brouillon": ["Save as draft", "حفظ كمسودة"],
  "Enregistrer une version": ["Save a version", "حفظ نسخة"],
  "Entrée": ["Inflow", "مدخول"],
  "Entrées": ["Inflows", "المداخيل"],
  "Entrées (12 mois)": ["Inflows (12 months)", "المداخيل (12 شهراً)"],
  "Exclusions": ["Exclusions", "الاستثناءات"],
  "Exercice": ["Fiscal year", "السنة المالية"],
  "Exercices & clôture": ["Fiscal years & closing", "السنوات المالية والإقفال"],
  "Exercices comptables": ["Fiscal years", "السنوات المالية"],
  "Exporter CSV": ["Export CSV", "تصدير CSV"],
  "Exporter PDF": ["Export PDF", "تصدير PDF"],
  "Fonctionnement": ["How it works", "طريقة العمل"],
  "Grand livre": ["General ledger", "دفتر الأستاذ العام"],
  "Génération multi-templates : UE, USAID, AFD, World Bank": ["Multi-template generation: EU, USAID, AFD, World Bank", "إنشاء متعدد النماذج: الاتحاد الأوروبي، USAID، AFD، البنك الدولي"],
  "Générer le PDF": ["Generate PDF", "إنشاء PDF"],
  "Générer les à-nouveaux": ["Generate opening balances", "إنشاء الأرصدة الافتتاحية"],
  "Journal": ["Journal", "اليومية"],
  "Journal…": ["Journal…", "اليومية…"],
  "Journaux": ["Journals", "اليوميات"],
  "Journaux comptables": ["Accounting journals", "اليوميات المحاسبية"],
  "La corbeille est vide": ["Trash is empty", "سلة المحذوفات فارغة"],
  "Lettrage": ["Reconciliation", "المطابقة"],
  "Lettrage des comptes de tiers": ["Third-party account reconciliation", "مطابقة حسابات الغير"],
  "Lettre": ["Letter", "الرمز"],
  "Lettrer": ["Reconcile", "مطابقة"],
  "Leçons apprises / bonnes pratiques": ["Lessons learned / good practices", "الدروس المستفادة / الممارسات الجيدة"],
  "Libellé": ["Label", "التسمية"],
  "Libellé (ex. 2e tranche bailleur)": ["Label (e.g. 2nd donor tranche)", "التسمية (مثال: الدفعة الثانية من المانح)"],
  "Libellé de l'écriture": ["Entry label", "تسمية القيد"],
  "Libellé de période": ["Period label", "تسمية الفترة"],
  "Ligne": ["Line", "السطر"],
  "Modèles du système normal SYSCOHADA révisé, établis à partir des seules écritures validées.": ["Revised SYSCOHADA standard system models, built from validated entries only.", "نماذج النظام العادي لـ SYSCOHADA المنقح، معدّة من القيود المصادق عليها فقط."],
  "Montant": ["Amount", "المبلغ"],
  "Montant (XOF)": ["Amount (XOF)", "المبلغ (XOF)"],
  "Montant XOF": ["Amount XOF", "المبلغ XOF"],
  "Nature": ["Type", "الطبيعة"],
  "Non lettrées": ["Unreconciled", "غير مطابقة"],
  "Notes": ["Notes", "ملاحظات"],
  "Nouvelle écriture": ["New entry", "قيد جديد"],
  "N° pièce": ["Voucher no.", "رقم المستند"],
  "N° écriture": ["Entry no.", "رقم القيد"],
  "Vue du tableau de bord": ["Dashboard view", "عرض لوحة القيادة"],
  "Administration": ["Administration", "الإدارة"],
  "Chef de projet": ["Project manager", "مدير المشروع"],
  "Mentor / consultant": ["Mentor / consultant", "مرشد / مستشار"],
  "Bailleur": ["Funder", "الجهة المانحة"],
  "Staff": ["Staff", "الموظفون"],
  "Entrepreneur": ["Entrepreneur", "رائد أعمال"],
  "Ouvert": ["Open", "مفتوح"],
  "Ouvrir un exercice": ["Open a fiscal year", "فتح سنة مالية"],
  "Paramètres": ["Settings", "الإعدادات"],
  "Partie": ["Section", "القسم"],
  "Pas de fiche de fonctionnement pour cette racine.": ["No guide for this account root.", "لا يوجد دليل لهذا الجذر."],
  "Pièce": ["Voucher", "المستند"],
  "Plan comptable": ["Chart of accounts", "دليل الحسابات"],
  "Plan comptable SYSCOHADA révisé": ["Revised SYSCOHADA chart of accounts", "دليل حسابات SYSCOHADA المنقح"],
  "Poste": ["Item", "البند"],
  "Progrès / résumé exécutif": ["Progress / executive summary", "التقدم / الملخص التنفيذي"],
  "Prévisions de trésorerie": ["Cash forecasts", "توقعات الخزينة"],
  "Rapports bailleurs": ["Donor reports", "تقارير المانحين"],
  "Rapprochez factures et règlements d'un même compte : cochez des lignes dont le total débit égale le total crédit, puis lettrez-les.": ["Match invoices and payments on the same account: tick lines whose total debit equals total credit, then reconcile them.", "طابق الفواتير والمدفوعات لنفس الحساب: حدد الأسطر التي يساوي مجموع مدينها مجموع دائنها ثم طابقها."],
  "Rechercher…": ["Search…", "بحث…"],
  "Rejeter": ["Reject", "رفض"],
  "Rejeté": ["Rejected", "مرفوض"],
  "Report à nouveau": ["Retained earnings", "المرحّل من جديد"],
  "Restaurer": ["Restore", "استعادة"],
  "Réalisé": ["Actual", "المنجز"],
  "SYSCOHADA révisé · montants en Franc CFA (XOF)": ["Revised SYSCOHADA · amounts in CFA franc (XOF)", "SYSCOHADA المنقح · المبالغ بالفرنك الإفريقي (XOF)"],
  "Saisie d'écritures": ["Journal entries", "إدخال القيود"],
  "Saisissez un compte de tiers (3 chiffres minimum, ex. 401, 411, 421).": ["Enter a third-party account (min. 3 digits, e.g. 401, 411, 421).", "أدخل حساب غير (3 أرقام على الأقل، مثال 401، 411، 421)."],
  "Saisissez un compte ou une racine de compte (2 chiffres minimum).": ["Enter an account or account root (min. 2 digits).", "أدخل حساباً أو جذر حساب (رقمان على الأقل)."],
  "Sections narratives": ["Narrative sections", "الأقسام السردية"],
  "Sens": ["Direction", "الاتجاه"],
  "Solde": ["Balance", "الرصيد"],
  "Solde créditeur": ["Credit balance", "رصيد دائن"],
  "Solde cumulé prévisionnel": ["Projected cumulative balance", "الرصيد التراكمي المتوقع"],
  "Solde débiteur": ["Debit balance", "رصيد مدين"],
  "Solde net période": ["Net balance for period", "صافي رصيد الفترة"],
  "Sortie": ["Outflow", "مصروف"],
  "Sorties": ["Outflows", "المصاريف"],
  "Sorties (12 mois)": ["Outflows (12 months)", "المصاريف (12 شهراً)"],
  "Soumettre": ["Submit", "إرسال"],
  "Soumis": ["Submitted", "مُرسل"],
  "Source": ["Source", "المصدر"],
  "Statut": ["Status", "الحالة"],
  "Subvention": ["Grant", "المنحة"],
  "Supprimer définitivement": ["Delete permanently", "حذف نهائي"],
  "Supprimer la ligne": ["Delete line", "حذف السطر"],
  "Sélectionner": ["Select", "اختيار"],
  "Tableau des flux de trésorerie": ["Cash flow statement", "جدول التدفقات النقدية"],
  "Template bailleur": ["Donor template", "نموذج المانح"],
  "Totaux": ["Totals", "المجاميع"],
  "Tous types": ["All types", "كل الأنواع"],
  "Toutes": ["All", "الكل"],
  "Toutes classes": ["All classes", "كل الأصناف"],
  "Toutes sources": ["All sources", "كل المصادر"],
  "Trésorerie consolidée": ["Consolidated treasury", "الخزينة الموحدة"],
  "Type": ["Type", "النوع"],
  "Valider": ["Validate", "مصادقة"],
  "Validé": ["Validated", "مصادق عليه"],
  "Validée": ["Validated", "مصادق عليها"],
  "Versions et validation": ["Versions & approval", "النسخ والمصادقة"],
  "Voir le fonctionnement du compte": ["See how the account works", "عرض طريقة عمل الحساب"],
  "Écritures comptables": ["Journal entries", "القيود المحاسبية"],
  "Éléments de contrôle": ["Control points", "عناصر الرقابة"],
  "Éléments supprimés — restaurables par les administrateurs et coordinateurs": ["Deleted items — restorable by administrators and coordinators", "العناصر المحذوفة — قابلة للاستعادة من قبل المسؤولين والمنسقين"],
  "États financiers": ["Financial statements", "القوائم المالية"],

  "1. Contrôles avant clôture": ["1. Pre-closing checks", "1. فحوصات ما قبل الإقفال"],
  "2. Écritures d'inventaire": ["2. Year-end entries", "2. قيود الجرد"],
  "3. Résultat et affectation": ["3. Profit and allocation", "3. النتيجة والتخصيص"],
  "4. Clôture et à-nouveaux : depuis le menu Exercices.": ["4. Closing and opening balances: from Fiscal years.", "4. الإقفال والأرصدة الافتتاحية: من قائمة السنوات المالية."],
  "Aucune écriture en brouillon": ["No draft entries", "لا توجد قيود مسودة"],
  "Balance équilibrée": ["Balanced trial balance", "ميزان متوازن"],
  "Comptes d'attente 47 soldés": ["Suspense accounts 47 cleared", "تصفية الحسابات المعلقة 47"],
  "Dotations aux amortissements passées": ["Depreciation entries posted", "تم تسجيل قيود الاستهلاك"],
  "Mouvements de trésorerie rapprochés": ["Cash movements reconciled", "تمت مطابقة حركات الخزينة"],
  "Déclarations de TVA établies": ["VAT returns prepared", "تم إعداد إقرارات الضريبة"],
  "Générer les dotations": ["Generate depreciation", "إنشاء قيود الاستهلاك"],
  "Variation de stock": ["Inventory variation", "تغير المخزون"],
  "Résultat de l'exercice": ["Profit for the year", "نتيجة السنة المالية"],
  "Réserve légale (111)": ["Legal reserve (111)", "الاحتياطي القانوني (111)"],
  "Autres réserves (118)": ["Other reserves (118)", "احتياطيات أخرى (118)"],
  "Dividendes (465)": ["Dividends (465)", "توزيعات الأرباح (465)"],
  "Report à nouveau (12)": ["Retained earnings (12)", "الأرباح المرحلة (12)"],
  "Passer l'affectation": ["Post allocation", "تسجيل التخصيص"],
  "Emprunt": ["Loan", "القرض"], "Prêteur": ["Lender", "المُقرض"], "Capital": ["Principal", "رأس المال"],
  "Taux": ["Rate", "المعدل"], "Restant dû": ["Outstanding", "المتبقي"], "Échéance": ["Instalment", "القسط"],
  "Intérêts": ["Interest", "الفوائد"], "Restant": ["Remaining", "المتبقي"], "Payée le": ["Paid on", "دُفع في"],
  "Compte de trésorerie": ["Cash account", "حساب الخزينة"], "Mois": ["Months", "الأشهر"],
  "Dotation": ["Provision", "المخصص"], "Reprise": ["Reversal", "الاسترجاع"], "Extournée": ["Reversed", "معكوسة"],
  "Mouvement": ["Movement", "الحركة"], "Comptes": ["Accounts", "الحسابات"], "Inventaire": ["Inventory count", "الجرد"],
  "Article": ["Item", "الصنف"], "Quantité": ["Quantity", "الكمية"], "Qté": ["Qty", "الكمية"],
  "Coût unitaire": ["Unit cost", "تكلفة الوحدة"], "Valeur": ["Value", "القيمة"], "Valeur totale du stock (CMUP)": ["Total inventory value (weighted average)", "القيمة الإجمالية للمخزون (المتوسط المرجح)"],
  "Période": ["Period", "الفترة"], "TVA collectée": ["Output VAT", "ضريبة القيمة المضافة المحصلة"], "TVA déductible": ["Input VAT", "ضريبة القيمة المضافة القابلة للخصم"],
  "Crédit antérieur": ["Prior credit", "الرصيد السابق"], "TVA due (4441)": ["VAT payable (4441)", "الضريبة المستحقة (4441)"], "Crédit à reporter": ["Credit carried forward", "الرصيد المرحل"],
  "Calculer la déclaration": ["Calculate return", "حساب الإقرار"], "Comptabiliser": ["Post", "ترحيل"],
  "Actionnaire": ["Shareholder", "المساهم"], "Actions": ["Shares", "الأسهم"], "Nominal": ["Par value", "القيمة الاسمية"],
  "Libéré": ["Paid up", "المحرر"], "Partie liée": ["Related party", "طرف ذو علاقة"], "Personne physique": ["Individual", "شخص طبيعي"], "Personne morale": ["Legal entity", "شخص اعتباري"],
  "Rapprocher automatiquement": ["Auto-reconcile", "مطابقة تلقائية"], "Importer le relevé": ["Import statement", "استيراد كشف الحساب"],
  "État de rapprochement": ["Reconciliation statement", "بيان المطابقة"], "Solde relevé": ["Statement balance", "رصيد الكشف"], "Solde comptable": ["Book balance", "الرصيد الدفتري"], "Écart": ["Difference", "الفرق"],
  "Lignes du relevé non rapprochées": ["Unmatched statement lines", "أسطر الكشف غير المطابقة"], "Mouvements comptables non rapprochés": ["Unmatched book movements", "الحركات الدفترية غير المطابقة"],
  "État": ["Statement", "القائمة"], "Réf.": ["Ref.", "المرجع"], "Comptes repris": ["Mapped accounts", "الحسابات المدرجة"], "Comptes mouvementés": ["Active accounts", "الحسابات المتحركة"],
  "sauf": ["except", "باستثناء"], "amort./dépr.": ["depr./imp.", "استهلاك/انخفاض"], "Solde net": ["Net balance", "الرصيد الصافي"],
  "Dénomination": ["Legal name", "الاسم القانوني"], "Forme juridique": ["Legal form", "الشكل القانوني"], "Adresse": ["Address", "العنوان"], "Activité": ["Activity", "النشاط"],
  "Effectif actif": ["Active workforce", "القوى العاملة النشطة"], "Femmes": ["Women", "نساء"], "Hommes": ["Men", "رجال"], "Masse salariale": ["Payroll", "كتلة الأجور"], "Charges sociales": ["Social contributions", "الاشتراكات الاجتماعية"],
  "Rubrique": ["Item", "البند"], "Description": ["Description", "الوصف"], "Données reprises automatiquement": ["Automatically sourced data", "بيانات مستخرجة تلقائياً"],
  "Plaquette SYSCOHADA": ["SYSCOHADA financial package", "حزمة القوائم المالية SYSCOHADA"], "Télécharger la plaquette PDF": ["Download PDF package", "تنزيل الحزمة بصيغة PDF"],
  "Afficher l'état": ["View statement", "عرض القائمة"], "Organisation": ["Organisation", "المؤسسة"], "parts": ["shares", "حصص"], "rubriques": ["items", "بنود"], "états": ["statements", "قوائم"], "notes calculées": ["calculated notes", "إيضاحات محسوبة"], "annexes structurées": ["structured appendices", "ملاحق منظمة"],
  "Auxiliaires clients & fournisseurs": ["Customer & supplier ledgers", "دفاتر العملاء والموردين"], "Rapprochement bancaire": ["Bank reconciliation", "المطابقة البنكية"], "Emprunts": ["Loans", "القروض"], "Régularisations & provisions": ["Accruals & provisions", "التسويات والمخصصات"], "Stocks": ["Inventory", "المخزون"], "Déclaration de TVA": ["VAT return", "إقرار الضريبة على القيمة المضافة"], "Actionnaires": ["Shareholders", "المساهمون"], "Assistant de clôture": ["Closing assistant", "مساعد الإقفال"],
  "achats": ["purchases", "المشتريات"], "ventes": ["sales", "المبيعات"], "banque": ["bank", "البنك"], "caisse": ["cash", "الصندوق"], "paie": ["payroll", "الأجور"], "od": ["general", "عمليات متنوعة"], "Journal créé": ["Journal created", "تم إنشاء اليومية"],
  "Comptabilité": ["Accounting", "المحاسبة"],
  "Contrôles d'intégrité": ["Integrity checks", "فحوصات السلامة"], "Contrôles automatiques de cohérence de la comptabilité.": ["Automatic accounting consistency checks.", "فحوصات تلقائية لاتساق المحاسبة."], "Relancer": ["Run again", "إعادة التشغيل"], "Accès refusé ou erreur de chargement.": ["Access denied or loading error.", "تم رفض الوصول أو حدث خطأ في التحميل."],
  "Écritures déséquilibrées": ["Unbalanced entries", "قيود غير متوازنة"], "Brouillons en attente de validation": ["Drafts awaiting validation", "مسودات بانتظار المصادقة"], "Écritures hors des dates de l'exercice": ["Entries outside fiscal year dates", "قيود خارج تواريخ السنة المالية"], "Règlements antérieurs à leur facture": ["Payments dated before their invoice", "مدفوعات سابقة لفاتورتها"], "Achats possiblement comptés deux fois (bon de commande + facture fournisseur)": ["Purchases possibly counted twice (PO + supplier invoice)", "مشتريات ربما احتسبت مرتين (أمر شراء + فاتورة مورد)"],
  "Annuler": ["Cancel", "إلغاء"],
  "Enregistrer": ["Save", "حفظ"],
};

// Phrases des écrans internes : chargées à la demande (anglais / arabe) pour ne pas alourdir la version française
let ECRANS: Record<string, [string, string]> = {};
let chargementEcrans: Promise<void> | null = null;
export function chargerPhrasesEcrans(): Promise<void> {
  chargementEcrans ??= import("./phrasesEcrans").then((m) => { ECRANS = m.ECRANS_PHRASES; });
  return chargementEcrans;
}

export function tr(fr: string): string {
  if (current === "fr") return fr;
  const e = P[fr] ?? ECRANS[fr];
  return e ? (current === "en" ? e[0] : e[1]) : fr;
}

/** Traduction d'une phrase si le dictionnaire la connaît (sinon null) : utilisée par la traduction des écrans. */
export function phraseConnue(fr: string, langue: Loc): string | null {
  if (langue === "fr") return null;
  const e = P[fr] ?? ECRANS[fr];
  return e ? (langue === "en" ? e[0] : e[1]) : null;
}

/** Langue courante des phrases (fr, en, ar). */
export const phraseLocale = (): Loc => current;

/** tr() avec variables : trf("Clôture le {date}", { date }) ; la clé reste le français avec ses {variables}. */
export function trf(fr: string, vars: Record<string, string | number>): string {
  return tr(fr).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

/** Messages d'erreur du serveur (en français) traduits quand on les connaît. */
export function trServeur(message: string): string {
  const m = /^Vous pourrez candidater de nouveau à partir du (.+)$/.exec(message);
  if (m) return trf("Vous pourrez candidater de nouveau à partir du {date}", { date: m[1] });
  return tr(message);
}

/** Format de date selon la langue courante. */
export const localeDate = (): string => (current === "en" ? "en-GB" : current === "ar" ? "ar" : "fr-FR");
