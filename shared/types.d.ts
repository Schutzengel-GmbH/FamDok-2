import {
  WarningType,
  WarningLevel,
  FormType,
  ANSWER_DEFAULT_INCLUDE,
  QUESTION_DEFAULT_INCLUDE,
  CONTACT_DOCUMENTATION_DEFAULT_INCLUDE,
} from "./consts";
import {
  ContactDocumentation,
  Prisma,
  Role,
  Tag,
} from "../shared/generated/prisma/client";
import {
  CASE_DEFAULT_INCLUDE,
  CASE_ANON_INCLUDE,
  CASE_ATTACHMENT_DEFAULT_INCLUDE,
  DOCUMENT_DEFAULT_INCLUDE,
  FAMILY_DEFAULT_INCLUDE,
  ORGANISATION_DEFAULT_INCLUDE,
  SUBORGANISATION_DEFAULT_INCLUDE,
  CASEFORM_DEFAULT_INCLUDE,
  CASEFORMRESPONSE_DEFAULT_INCLUDE,
  GENERALFORM_DEFAULT_INCLUDE,
  GENERALFORMRESPONSE_DEFAULT_INCLUDE,
  USER_DEFAULT_INCLUDE,
} from "./consts";
import z from "zod";
import { SettingsKeys, Settings as SettingsZ } from "./api/settings";
import { ContactDocumentationScalarFieldEnum } from "./generated/prisma/internal/prismaNamespace";

export interface AuthHandlerConfig {
  overrideAsAdmin?: boolean;
  overrideWithRoles?: Role[];
}

export interface MatchIdAuthHandlerConfig extends AuthHandlerConfig {
  overrideIdParamName?: string;
}

type Handover = {
  caseId: string;
  date: Date;
  removedIds: string[];
  addedIds: string[];
  notes?: string;
};

// Helper types to simplify Prisma types

type FullAnswer = Prisma.AnswerGetPayload<{
  include: typeof ANSWER_DEFAULT_INCLUDE;
}>;

type FullQuestion = Prisma.QuestionGetPayload<{
  include: typeof QUESTION_DEFAULT_INCLUDE;
}>;

type FullCase = Prisma.CaseGetPayload<{
  include: typeof CASE_DEFAULT_INCLUDE;
}>;

type AnonCase = Prisma.CaseGetPayload<{ include: typeof CASE_ANON_INCLUDE }>;

type AnonContactDocumentation = Omit<
  ContactDocumentation,
  "userId" | "answers" | "zusammenfassung" | "dokumentation" | "start" | "end"
>;

type FullFamily = Prisma.FamilyGetPayload<{
  include: typeof FAMILY_DEFAULT_INCLUDE;
}>;

type FullOrganisation = Prisma.OrganisationGetPayload<{
  include: typeof ORGANISATION_DEFAULT_INCLUDE;
}>;

type FullSubOrganisation = Prisma.SubOrganisationGetPayload<{
  include: typeof SUBORGANISATION_DEFAULT_INCLUDE;
}>;

type FullCaseForm = Prisma.CaseFormGetPayload<{
  include: typeof CASEFORM_DEFAULT_INCLUDE;
}>;

type FullCaseFormResponse = Prisma.CaseFormResponseGetPayload<{
  include: typeof CASEFORMRESPONSE_DEFAULT_INCLUDE;
}>;

type FullGeneralForm = Prisma.GeneralFormGetPayload<{
  include: typeof GENERALFORM_DEFAULT_INCLUDE;
}>;

type FullGeneralFormResponse = Prisma.GeneralFormResponseGetPayload<{
  include: typeof GENERALFORMRESPONSE_DEFAULT_INCLUDE;
}>;

type FullUser = Prisma.UserGetPayload<{ include: typeof USER_DEFAULT_INCLUDE }>;

/** Account state kept in Keycloak (not the app DB), merged into the admin user list. */
type KcStatus = {
  enabled: boolean;
  emailVerified: boolean;
  /** Keycloak required actions still open, e.g. UPDATE_PASSWORD after an invite */
  pendingActions: string[];
};

/** `kcStatus` is missing when Keycloak couldn't be reached or has no matching account. */
type AdminUser = FullUser & { kcStatus?: KcStatus };

/** Response of creating a user. The password is only ever returned here, once - it is not
 * stored anywhere. `linkedExisting` marks an existing Keycloak account that was linked instead
 * of created; its credentials are left unchanged, so there is no password and no invite. */
type UserWithTempPassword = AdminUser & {
  tempPassword?: string;
  linkedExisting: boolean;
};

/** The shape a FullUser is reduced to for Controller/OrgController - every identifying field is
 * stripped, leaving only what's needed to render an "Org1 - SubOrg2" label. */
type AnonUser = Omit<FullUser, "firstName" | "lastName" | "email" | "kcId">;

type FullContactDocumentation = Prisma.ContactDocumentationGetPayload<{
  include: typeof CONTACT_DOCUMENTATION_DEFAULT_INCLUDE;
}>;

type FullDocument = Omit<
  Prisma.DocumentGetPayload<{ include: typeof DOCUMENT_DEFAULT_INCLUDE }>,
  "storageKey"
>;

type FullCaseAttachment = Omit<
  Prisma.CaseAttachmentGetPayload<{
    include: typeof CASE_ATTACHMENT_DEFAULT_INCLUDE;
  }>,
  "storageKey"
>;

type FullTag = Tag;

declare global {
  /** Define the Express interfaces for our application
   */
  namespace Express {
    export interface User extends FullUser {}
  }
}

type RequiredKeys<T> = {
  [K in keyof T]-?: {} extends Pick<T, K> ? never : K;
}[keyof T];

type Warning =
  | {
      level: WarningLevel;
      type: WarningType.ZV_EXPIRING_SOON | WarningType.ZV_EXPIRED;
      data: { zielvereinbarungsId: string; caseId: string; finishBy: Date };
    }
  | {
      level: WarningLevel;
      type: WarningType.CASE_NO_CONTACT;
      data: { caseId: string; lastContact: Date | null };
    }
  | {
      level: WarningLevel;
      type: WarningType.UNFINISHED_FORM;
      data: {
        formType: FormType.CASE_FORM;
        responseId: string;
        caseId: string;
        formId: string;
        unfinishedQuestions: FullQuestion[];
      };
    }
  | {
      level: WarningLevel;
      type: WarningType.UNFINISHED_FORM;
      data: {
        formType: FormType.GENERAL_FORM;
        responseId: string;
        caseId: string;
        formId: string;
        unfinishedQuestions: FullQuestion[];
      };
    }
  | {
      level: WarningLevel;
      type: WarningType.UNFINISHED_FORM;
      data: {
        formType: FormType.CONTACT_DOC;
        responseId: string;
        caseId: string;
        formId: "CONTACT_DOC";
        unfinishedQuestions: {
          date: Date | null | undefined;
          dokumentation: boolean;
          duration: boolean;
          zusammenfassung: boolean;
          artDerBetreuung: boolean;
        };
      };
    }
  | {
      level: WarningLevel;
      type: WarningType.UNFINISHED_FORM;
      data: {
        formType: FormType.CLOSING_DOC;
        responseId: string;
        caseId: string;
        formId: string;
        unfinishedQuestions: FullQuestion[];
      };
    }
  | {
      level: WarningLevel;
      type: WarningType.CLOSED_WITHOUT_DOC;
      data: { caseId: string; closedAt: Date };
    }
  | {
      level: WarningLevel;
      type: WarningType.PENDING_PERSONAL_DATA_DELETION;
      data: { caseId: string; personalDataDueAt: Date };
    }
  | {
      level: WarningLevel;
      type: WarningType.HANDOVER_RECEIVED;
      data: { caseId: string; handoverDate: Date };
    };

type KeyOfType<T, V> = keyof {
  [P in keyof T as T[P] extends V ? P : never]: any;
};

type SettingsKey = z.infer<typeof SettingsKeys>;

type Settings = z.infer<typeof SettingsZ>;
