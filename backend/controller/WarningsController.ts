import { add, isBefore, sub } from 'date-fns';
import { prisma } from '../db';
import { Warning } from '../../shared/types';
import {
  CONTACT_DOCUMENTATION_DEFAULT_INCLUDE,
  FormType,
  QUESTION_DEFAULT_INCLUDE,
  WarningLevel,
  WarningType,
} from '../../shared/consts';
import { Answer } from '../../shared/generated/prisma/client';

export class WarningsController {
  static async getWarnings(userId: string): Promise<Warning[]> {
    const warnings: Warning[] = [];

    const now = new Date();

    // check expiring and expired ZV
    const zvs = await prisma.zielvereinbarung.findMany({
      where: {
        case: { responsibleUsers: { some: { id: userId } }, closedAt: null },
        finishBy: { lt: add(now, { months: 1 }) },
        status: 'inProgress',
      },
    });
    for (const zv of zvs) {
      if (!zv.caseId) continue;

      if (isBefore(zv.finishBy, now))
        warnings.push({
          level: WarningLevel.WARNING,
          type: WarningType.ZV_EXPIRED,
          data: {
            zielvereinbarungsId: zv.id,
            caseId: zv.caseId,
            finishBy: zv.finishBy,
          },
        });
      else
        warnings.push({
          level: WarningLevel.INFO,
          type: WarningType.ZV_EXPIRING_SOON,
          data: {
            zielvereinbarungsId: zv.id,
            caseId: zv.caseId,
            finishBy: zv.finishBy,
          },
        });
    }
    // check case contacts
    // get latest contact for each
    const userCases = await prisma.case.findMany({
      where: {
        responsibleUsers: { some: { id: userId } },
        personalDataDeletedAt: null,
        closedAt: null,
      },
      include: {
        contactDocumentation: {
          take: 1,
          orderBy: { date: { sort: 'desc', nulls: 'last' } },
        },
      },
    });

    for (const c of userCases) {
      const contact = c.contactDocumentation
        ? c.contactDocumentation[0]
        : undefined;

      if (!contact)
        warnings.push({
          level: WarningLevel.INFO,
          type: WarningType.CASE_NO_CONTACT,
          data: {
            caseId: c.id,
            lastContact: null,
          },
        });
      else if (contact.date && isBefore(contact.date, sub(now, { months: 2 })))
        warnings.push({
          level: WarningLevel.INFO,
          type: WarningType.CASE_NO_CONTACT,
          data: {
            caseId: c.id,
            lastContact: contact.date,
          },
        });
    }
    // check forms
    //  - check contactDocs
    const contactDocumentations = await prisma.contactDocumentation.findMany({
      where: {
        case: {
          id: { in: userCases.map((c) => c.id) },
          closedAt: null,
          personalDataDeletedAt: null,
        },
      },
    });
    const unfinishedContactDos = contactDocumentations.filter(
      (doc) =>
        doc.date === null ||
        !doc.dokumentation ||
        !doc.duration ||
        !doc.zusammenfassung ||
        doc.artDerBetreuung === null
    );
    for (const d of unfinishedContactDos) {
      warnings.push({
        level: WarningLevel.WARNING,
        type: WarningType.UNFINISHED_FORM,
        data: {
          formType: FormType.CONTACT_DOC,
          responseId: d.id,
          formId: 'CONTACT_DOC',
          caseId: d.caseId,
          unfinishedQuestions: {
            date: d.date,
            dokumentation: d.dokumentation == null,
            duration: d.duration == null,
            zusammenfassung: d.zusammenfassung == null,
            artDerBetreuung: d.artDerBetreuung == null,
          },
        },
      });
    }
    //  - check caseForms
    const caseFormResponses = await prisma.caseFormResponse.findMany({
      where: {
        case: {
          id: { in: userCases.map((c) => c.id) },
          closedAt: null,
          personalDataDeletedAt: null,
        },
      },
      include: {
        answers: { include: { question: QUESTION_DEFAULT_INCLUDE } },
      },
    });
    const unfinishedCaseFormResponses = caseFormResponses.filter((r) => {
      if (!r.caseFormId) return false;

      return r.answers.some((a) => {
        if (!a.question.required) return false;

        if (!a) return true;

        return (
          (!a.answerSelectId || a.answerSelectId.length < 1) &&
          a.answerBool === null &&
          !a.answerDate &&
          a.answerInt === null &&
          a.answerNum === null &&
          a.answerText === null &&
          !a.answerEncrypted
        );
      });
    });
    for (const r of unfinishedCaseFormResponses) {
      warnings.push({
        level: WarningLevel.WARNING,
        type: WarningType.UNFINISHED_FORM,
        data: {
          formType: FormType.CASE_FORM,
          responseId: r.id,
          caseId: r.caseId,
          formId: r.caseFormId!,
          unfinishedQuestions: r.answers
            .filter((a) => a.question.required)
            .filter(unansweredFilter)
            .map((a) => a.question),
        },
      });
    }

    const closingDocSetting = await prisma.setting.findUnique({
      where: { name: 'closing_doc' },
    });
    // if there is no closing doc set, this check makes no sense, so skip it - but still fall
    // through to the personal-data-deletion check below, which is unrelated to that setting.
    if (closingDocSetting) {
      // check closed cases
      const closedWithNoDoc = await prisma.case.findMany({
        where: {
          responsibleUsers: { some: { id: userId } },
          closedAt: { not: null },
          caseformResponses: { none: { caseFormId: closingDocSetting.value } },
          personalDataDeletedAt: null,
        },
      });
      for (const c of closedWithNoDoc) {
        warnings.push({
          level: WarningLevel.WARNING,
          type: WarningType.CLOSED_WITHOUT_DOC,
          data: {
            caseId: c.id,
            closedAt: c.closedAt!,
          },
        });
      }
    }

    // check cases with a pending personal-data deletion due date within the next 30 days
    const pendingDeletion = await prisma.case.findMany({
      where: {
        responsibleUsers: { some: { id: userId } },
        personalDataDueAt: { lte: add(now, { days: 30 }) },
        familyId: { not: null },
      },
    });
    for (const c of pendingDeletion) {
      warnings.push({
        level: isBefore(c.personalDataDueAt!, now)
          ? WarningLevel.WARNING
          : WarningLevel.INFO,
        type: WarningType.PENDING_PERSONAL_DATA_DELETION,
        data: {
          caseId: c.id,
          personalDataDueAt: c.personalDataDueAt!,
        },
      });
    }

    // cases that were handed over to the user and which they haven't acknowledged yet
    const handovers = await prisma.handover.findMany({
      where: {
        addedIds: { has: userId },
        NOT: [{ dismissedByIds: { has: userId } }, { createdById: userId }],
        case: {
          responsibleUsers: { some: { id: userId } },
          closedAt: null,
          personalDataDeletedAt: null,
        },
      },
      orderBy: { date: 'desc' },
    });
    // one warning per case, showing the latest handover
    const handoverCaseIds = new Set<string>();
    for (const h of handovers) {
      if (handoverCaseIds.has(h.caseId)) continue;
      handoverCaseIds.add(h.caseId);
      warnings.push({
        level: WarningLevel.INFO,
        type: WarningType.HANDOVER_RECEIVED,
        data: { caseId: h.caseId, handoverDate: h.date },
      });
    }

    return warnings;
  }

  /**
   * Dismisses the "case handed over to you" warning of a case for a user. Marks all of the
   * user's open handovers of this case as dismissed, since the warning shows only the latest.
   */
  static async dismissHandoverWarning(userId: string, caseId: string) {
    await prisma.handover.updateMany({
      where: {
        caseId,
        addedIds: { has: userId },
        NOT: { dismissedByIds: { has: userId } },
      },
      data: { dismissedByIds: { push: userId } },
    });
  }
}

/**
 * Whether an answer is empty. Encrypted answers can't be inspected, but the browser only sends
 * `answerEncrypted` for answers that have a value, so its presence counts as answered.
 */
function unansweredFilter(answer: Answer) {
  return (
    (!answer.answerSelectId || answer.answerSelectId.length < 1) &&
    answer.answerBool === null &&
    !answer.answerDate &&
    answer.answerInt === null &&
    answer.answerNum === null &&
    answer.answerText === null &&
    !answer.answerEncrypted
  );
}
