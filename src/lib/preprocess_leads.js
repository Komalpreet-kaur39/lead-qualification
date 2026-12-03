"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractLeadEmail = extractLeadEmail;
exports.preprocessLeads = preprocessLeads;
const email_validator_1 = require("./email_validator");
function extractLeadEmail(lead) {
    const raw = lead.Email ??
        lead.email ??
        lead["Email Address"] ??
        lead["email_address"] ??
        "";
    return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}
function preprocessLeads(leads) {
    const seenEmails = new Set();
    let blankEmailCount = 0;
    let invalidEmailCount = 0;
    let duplicateEmailCount = 0;
    const validLeads = leads.filter((lead) => {
        const email = extractLeadEmail(lead);
        if (!email) {
            blankEmailCount++;
            return false;
        }
        if (!(0, email_validator_1.isValidEmail)(email)) {
            invalidEmailCount++;
            return false;
        }
        if (seenEmails.has(email)) {
            duplicateEmailCount++;
            return false;
        }
        seenEmails.add(email);
        return true;
    });
    return {
        validLeads,
        blankEmailCount,
        invalidEmailCount,
        duplicateEmailCount,
    };
}
