"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeDomain = normalizeDomain;
exports.getRegistrableDomain = getRegistrableDomain;
exports.getDomainSld = getDomainSld;
exports.isPersonalEmail = isPersonalEmail;
exports.checkEmailDomainMatch = checkEmailDomainMatch;
exports.cleanFirstName = cleanFirstName;
exports.cleanCompanyName = cleanCompanyName;
exports.evaluatePostFitChecks = evaluatePostFitChecks;
const PUBLIC_MAILBOX_DOMAINS = new Set([
    "gmail.com",
    "googlemail.com",
    "yahoo.com",
    "ymail.com",
    "hotmail.com",
    "outlook.com",
    "live.com",
    "msn.com",
    "icloud.com",
    "me.com",
    "aol.com",
    "protonmail.com",
    "proton.me",
]);
const MULTI_PART_TLDS = new Set([
    "co.uk",
    "org.uk",
    "ac.uk",
    "gov.uk",
    "com.au",
    "net.au",
    "org.au",
    "co.in",
    "net.in",
    "org.in",
    "com.br",
    "com.mx",
    "co.za",
    "co.nz",
    "co.jp",
    "co.il",
    "com.sg",
    "com.hk",
    "com.tr",
    "com.ar",
    "com.co",
]);
function normalizeDomain(input) {
    if (!input)
        return null;
    let value = input.trim().toLowerCase();
    if (!value)
        return null;
    if (value.includes("@")) {
        value = value.split("@").pop() || "";
    }
    try {
        const url = new URL(value.startsWith("http://") || value.startsWith("https://")
            ? value
            : `https://${value}`);
        const host = url.hostname.replace(/^www\./, "").toLowerCase();
        return host || null;
    }
    catch {
        const cleaned = value
            .replace(/^https?:\/\//, "")
            .replace(/^www\./, "")
            .split("/")[0]
            ?.split("?")[0]
            ?.trim();
        return cleaned || null;
    }
}
function getRegistrableDomain(domain) {
    const parts = domain.toLowerCase().split(".").filter(Boolean);
    if (parts.length <= 2)
        return parts.join(".");
    const lastTwo = parts.slice(-2).join(".");
    if (MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3) {
        return parts.slice(-3).join(".");
    }
    return lastTwo;
}
function getDomainSld(domain) {
    const registrable = getRegistrableDomain(domain);
    const parts = registrable.split(".");
    return parts[0] || registrable;
}
function isPersonalEmail(email, companyDomain) {
    const emailDomain = normalizeDomain(email);
    if (!emailDomain) {
        return { isPersonal: false, emailDomain: null, exceptionApplied: false };
    }
    if (!PUBLIC_MAILBOX_DOMAINS.has(emailDomain)) {
        return { isPersonal: false, emailDomain, exceptionApplied: false };
    }
    const normalizedCompanyDomain = normalizeDomain(companyDomain);
    if (normalizedCompanyDomain) {
        const companyRoot = getRegistrableDomain(normalizedCompanyDomain);
        const emailRoot = getRegistrableDomain(emailDomain);
        if (companyRoot === emailRoot || normalizedCompanyDomain === emailDomain) {
            return { isPersonal: false, emailDomain, exceptionApplied: true };
        }
    }
    return { isPersonal: true, emailDomain, exceptionApplied: false };
}
const DOMAIN_SUFFIX_VARIATIONS = [
    "inc",
    "corp",
    "co",
    "hq",
    "group",
    "tech",
    "technologies",
    "solutions",
    "services",
    "global",
    "usa",
    "us",
    "uk",
    "eu",
    "ca",
    "labs",
    "app",
    "ai",
    "io",
    "llc",
];
function stripHyphensAndSuffix(sld) {
    let clean = sld.replace(/-/g, "");
    for (const suffix of DOMAIN_SUFFIX_VARIATIONS) {
        if (clean.length > suffix.length + 3 && clean.endsWith(suffix)) {
            clean = clean.slice(0, -suffix.length);
            break;
        }
    }
    return clean;
}
function checkEmailDomainMatch(email, companyDomain, companyName) {
    const emailDomain = normalizeDomain(email);
    if (!emailDomain) {
        return { matched: false, reason: "Missing email domain" };
    }
    const normalizedCompanyDomain = normalizeDomain(companyDomain);
    if (!normalizedCompanyDomain) {
        if (companyName) {
            const normalizedName = cleanCompanyName(companyName)
                .toLowerCase()
                .replace(/[^a-z0-9]/g, "");
            const emailSld = getDomainSld(emailDomain).replace(/-/g, "");
            if (normalizedName && emailSld === normalizedName) {
                return { matched: true, reason: "Email domain matches company name" };
            }
        }
        return { matched: false, reason: "Missing company domain" };
    }
    const emailRoot = getRegistrableDomain(emailDomain);
    const companyRoot = getRegistrableDomain(normalizedCompanyDomain);
    // 1. Exact domain or registrable root match (handles subdomains like go.company.com)
    if (emailDomain === normalizedCompanyDomain || emailRoot === companyRoot) {
        return { matched: true, reason: "Exact domain match" };
    }
    // 2. Subdomain relationship
    if (emailDomain.endsWith(`.${companyRoot}`) ||
        normalizedCompanyDomain.endsWith(`.${emailRoot}`)) {
        return { matched: true, reason: "Subdomain match" };
    }
    // 3. Same second-level domain across different TLDs (e.g., pat@acme.io vs acme.com)
    const emailSld = getDomainSld(emailRoot);
    const companySld = getDomainSld(companyRoot);
    if (emailSld === companySld) {
        return {
            matched: true,
            reason: `Matched company name across different TLD (${emailRoot} vs ${companyRoot})`,
        };
    }
    // 4. Hyphen / common corporate suffix variations (e.g., acme-corp.com vs acme.com)
    const cleanEmailSld = stripHyphensAndSuffix(emailSld);
    const cleanCompanySld = stripHyphensAndSuffix(companySld);
    if (cleanEmailSld.length >= 4 &&
        cleanEmailSld === cleanCompanySld) {
        return {
            matched: true,
            reason: `Reasonable domain variation (${emailRoot} vs ${companyRoot})`,
        };
    }
    // 5. Email domain exactly matches cleaned company name (handles website redirects like OneAffiniti -> extu.com)
    if (companyName) {
        const normalizedCompany = cleanCompanyName(companyName)
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "");
        if (normalizedCompany.length >= 4 &&
            (emailSld.replace(/-/g, "") === normalizedCompany ||
                cleanEmailSld === normalizedCompany)) {
            return {
                matched: true,
                reason: `Email domain matches cleaned company name (${emailRoot})`,
            };
        }
    }
    return {
        matched: false,
        reason: `Email domain (${emailDomain}) does not match company domain (${normalizedCompanyDomain})`,
    };
}
const FIRST_NAME_PREFIX_REGEX = /^(?:professor|prof|miss|mrs|mr|ms|dr|sir)\.?(?:\s+|$)/i;
const SYMBOL_OR_EMOJI_REGEX = /[\p{Extended_Pictographic}\p{S}\uFE0F\u200D]/gu;
function cleanFirstName(rawName) {
    if (!rawName)
        return "";
    let text = rawName.trim();
    if (!text)
        return "";
    let removedPrefixOrSymbol = false;
    // Strip emojis and symbol characters
    const withoutSymbols = text.replace(SYMBOL_OR_EMOJI_REGEX, " ");
    if (withoutSymbols !== text) {
        removedPrefixOrSymbol = true;
        text = withoutSymbols;
    }
    // Strip leading non-letter punctuation (e.g., stray dots, bullets, dashes)
    const withoutLeadingPunct = text.replace(/^[^\p{L}\p{N}]+/gu, "");
    if (withoutLeadingPunct !== text) {
        removedPrefixOrSymbol = true;
        text = withoutLeadingPunct;
    }
    // Strip title prefixes repeatedly (e.g., "Dr. ", "Prof. ")
    text = text.trim();
    while (FIRST_NAME_PREFIX_REGEX.test(text)) {
        const next = text.replace(FIRST_NAME_PREFIX_REGEX, "").trim();
        if (next === text)
            break;
        removedPrefixOrSymbol = true;
        text = next;
    }
    // Clean trailing non-letter punctuation except internal hyphens/apostrophes
    text = text.replace(/[^\p{L}\p{N}\s'-]+/gu, " ").replace(/\s+/g, " ").trim();
    if (!text)
        return "";
    const words = text.split(" ").filter(Boolean);
    if (removedPrefixOrSymbol && words.length > 1) {
        return words[0];
    }
    return words.join(" ");
}
const LEGAL_SUFFIX_PATTERNS = [
    /,?\s+co\.?,?\s+ltd\.?$/i,
    /,?\s+pte\.?\s+ltd\.?$/i,
    /,?\s+pty\.?\s+ltd\.?$/i,
    /,?\s+s\.?a\.?r\.?l\.?$/i,
    /,?\s+sp\.?\s+z\s+o\.?o\.?$/i,
    /,?\s+sdn\.?\s+bhd\.?$/i,
    /,?\s+p\.?l\.?l\.?c\.?$/i,
    /,?\s+l\.?l\.?c\.?$/i,
    /,?\s+l\.?l\.?p\.?$/i,
    /,?\s+p\.?l\.?c\.?$/i,
    /,?\s+l\.?p\.?$/i,
    /,?\s+p\.?c\.?$/i,
    /,?\s+p\.?a\.?$/i,
    /,?\s+inc\.?(?:\s*,)?$/i,
    /,?\s+ltd\.?$/i,
    /,?\s+limited$/i,
    /,?\s+corp\.?$/i,
    /,?\s+corporation$/i,
    /,?\s+company$/i,
    /,?\s+co\.?$/i,
    /,?\s+gmbh$/i,
    /,?\s+s\.?a\.?$/i,
    /,?\s+b\.?v\.?$/i,
    /,?\s+n\.?v\.?$/i,
    /,?\s+a\.?g\.?$/i,
    /,?\s+s\.?l\.?$/i,
    /,?\s+s\.?r\.?l\.?$/i,
    /,?\s+berhad$/i,
];
function cleanCompanyName(rawName) {
    if (!rawName)
        return "";
    let text = rawName
        .replace(/[®™©]/g, "")
        .replace(/\s+/g, " ")
        .trim();
    if (!text)
        return "";
    // Handle acronym + legal suffix + expanded parenthetical name, e.g. "TFWW, Inc (TForce Worldwide)" -> "TForce Worldwide"
    const acronymParenMatch = text.match(/^([^()]+?)\s*\(([^()]+)\)\s*$/);
    if (acronymParenMatch) {
        const beforeParen = acronymParenMatch[1].trim();
        const insideParen = acronymParenMatch[2].trim();
        let strippedBefore = beforeParen;
        for (const pattern of LEGAL_SUFFIX_PATTERNS) {
            strippedBefore = strippedBefore.replace(pattern, "").trim();
        }
        strippedBefore = strippedBefore.replace(/[,\s]+$/, "");
        const isBeforeAcronym = strippedBefore.length > 0 &&
            strippedBefore.length <= 8 &&
            !/\s/.test(strippedBefore) &&
            strippedBefore === strippedBefore.toUpperCase();
        const isInsideFullName = insideParen.length > strippedBefore.length &&
            !/^(?:now|formerly|dba)\s+/i.test(insideParen);
        if (isBeforeAcronym && isInsideFullName) {
            text = insideParen;
        }
        else {
            // Otherwise remove trailing parenthetical acronyms/notes like "(GST)", "(PHSL)", "(now Marketbridge)"
            text = beforeParen;
        }
    }
    // Remove extra headlines/taglines separated by " - ", " — ", " – ", " | ", " :: "
    const headlineSplit = text.split(/\s+(?:-|—|–|\||::)\s+/);
    if (headlineSplit.length > 1 && headlineSplit[0].trim().length >= 2) {
        // Preserve short geographic/division suffixes only if it's clearly a company name,
        // while removing taglines like "Forceget Supply Chain Logistics - Powered by AI"
        text = headlineSplit[0].trim();
    }
    // Strip legal suffixes repeatedly from the end
    let changed = true;
    while (changed) {
        changed = false;
        const trimmed = text.replace(/[,.\s]+$/, (match) => match.includes(".") && /\b[A-Za-z]\.$/.test(text) ? "." : "");
        text = trimmed.trim();
        for (const pattern of LEGAL_SUFFIX_PATTERNS) {
            const next = text.replace(pattern, "").trim();
            if (next !== text && next.length > 0) {
                text = next;
                changed = true;
                break;
            }
        }
    }
    return text.replace(/[,-\s]+$/, "").replace(/\s+/g, " ").trim();
}
function evaluatePostFitChecks(input) {
    const effectiveCompanyDomain = normalizeDomain(input.companyDomain) ?? normalizeDomain(input.companyWebsite);
    const personal = isPersonalEmail(input.email, effectiveCompanyDomain);
    const personalEmailCheck = !personal.isPersonal;
    const domainMatch = checkEmailDomainMatch(input.email, effectiveCompanyDomain, input.companyName);
    const domainMatchCheck = domainMatch.matched;
    const cleanedFirst = cleanFirstName(input.firstName);
    const cleanedCompany = cleanCompanyName(input.companyName);
    let rejectionReason = null;
    if (!personalEmailCheck) {
        rejectionReason = "Personal email address";
    }
    else if (!domainMatchCheck) {
        rejectionReason = "Email domain mismatch";
    }
    return {
        personalEmailCheck,
        domainMatchCheck,
        cleanedFirstName: cleanedFirst,
        cleanedCompanyName: cleanedCompany,
        finalQualified: personalEmailCheck && domainMatchCheck,
        rejectionReason,
        details: {
            emailDomain: personal.emailDomain,
            companyDomain: effectiveCompanyDomain,
            personalEmailException: personal.exceptionApplied,
            domainMatchReason: domainMatch.reason,
            originalFirstName: input.firstName ?? "",
            originalCompanyName: input.companyName ?? "",
        },
    };
}
