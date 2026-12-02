import { randomInt } from 'node:crypto';
import UserRepresentation from '@keycloak/keycloak-admin-client/lib/defs/userRepresentation';
import { FRONTEND_BASE_URL, KC_CLIENT } from '../config';
import getAdminClient from '../kcAdminClient';
import { prisma } from '../db';

import {
  canAccessAllUsers,
  canCreateUser,
  canEditUser,
  canManageAllUsers,
  canManageOrgUsers,
  canSeeOrgUsers,
  canSeeSubOrgUsers,
} from './authFns/UserAuthFns';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../util/authUtils';
import { Prisma, Role } from '../../shared/generated/prisma/client';
import { USER_DEFAULT_INCLUDE } from '../../shared/consts';
import {
  AdminUser,
  FullUser,
  KcStatus,
  UserWithTempPassword,
} from '../../shared/types';
import { KeyController } from './KeyController';
import { roleNeedsKeys } from './authFns/KeyAuthFns';
import {
  ROLES_REQUIRING_ORG,
  ROLES_WITHOUT_ORG,
  OrgUsersQuery,
  UserCreateRequest,
  UserEnabledRequest,
  UserUpdateRequest,
} from '../../shared/api';

/** How long the link in an invite email stays valid */
const INVITE_LIFESPAN_SECONDS = 7 * 24 * 60 * 60;
const INVITE_ACTIONS = ['UPDATE_PASSWORD', 'VERIFY_EMAIL'];

const TEMP_PASSWORD_CHARSETS = [
  'ABCDEFGHJKLMNPQRSTUVWXYZ',
  'abcdefghijkmnopqrstuvwxyz',
  '23456789',
  '!?#%+-_',
];

/** Random password containing every character class, without look-alikes like 0/O or 1/l. */
export function generateTempPassword(length = 16) {
  const all = TEMP_PASSWORD_CHARSETS.join('');
  const chars = TEMP_PASSWORD_CHARSETS.map((set) => set[randomInt(set.length)]);
  while (chars.length < length) chars.push(all[randomInt(all.length)]);

  // Fisher-Yates, so the guaranteed characters don't always lead
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function toKcStatus(kcUser: UserRepresentation): KcStatus {
  return {
    enabled: !!kcUser.enabled,
    emailVerified: !!kcUser.emailVerified,
    pendingActions: kcUser.requiredActions ?? [],
  };
}

export class UserController {
  /**
   * Get all users
   * @param user requesting user
   * @returns User[]
   */
  static async getAll(user: FullUser): Promise<AdminUser[]> {
    if (!canAccessAllUsers(user)) throw new ForbiddenError();

    const users = await prisma.user.findMany({
      include: USER_DEFAULT_INCLUDE,
    });
    if (!canManageAllUsers(user)) return users;

    return UserController.withKcStatus(users);
  }

  /**
   * Merges the Keycloak account state into the users. Keycloak being unreachable must not break
   * the user list, so users are returned without status in that case.
   */
  private static async withKcStatus(users: FullUser[]): Promise<AdminUser[]> {
    try {
      const adminClient = await getAdminClient();
      const kcUsers = await adminClient.users.find({
        briefRepresentation: false,
        max: 10000,
      });
      const byId = new Map(kcUsers.map((u) => [u.id, u]));

      return users.map((u) => {
        const kcUser = byId.get(u.kcId);
        return kcUser ? { ...u, kcStatus: toKcStatus(kcUser) } : u;
      });
    } catch (e) {
      console.error('could not load keycloak user status', e);
      return users;
    }
  }

  /** Single-user variant of `withKcStatus`, without loading every Keycloak account. */
  private static async withOwnKcStatus<U extends FullUser>(
    user: U
  ): Promise<U & { kcStatus?: KcStatus }> {
    try {
      const adminClient = await getAdminClient();
      const kcUser = await adminClient.users.findOne({ id: user.kcId });
      return kcUser ? { ...user, kcStatus: toKcStatus(kcUser) } : user;
    } catch (e) {
      console.error('could not load keycloak user status', e);
      return user;
    }
  }

  /**
   * Get all users in organisation
   * @param user requesting user
   * @param orgId ID of the organisation
   * @param where [Optional] filter
   * @returns User[]
   */
  static async getOrgUsers(
    user: FullUser,
    orgId: string,
    where?: OrgUsersQuery['where']
  ) {
    if (!canSeeOrgUsers(user, orgId)) throw new ForbiddenError();

    const users = await prisma.user.findMany({
      where: { ...where, organisationId: orgId },
      include: USER_DEFAULT_INCLUDE,
    });
    if (canManageOrgUsers(user, orgId))
      return UserController.withKcStatus(users);

    return users;
  }

  /**
   * Get all users in sub_organisation
   * @param user requesting user
   * @param subOrgId ID of sub_organisation
   * @returns User[]
   */
  static async getSubOrgUsers(user: FullUser, subOrgId: string) {
    if (!(await canSeeSubOrgUsers(user, subOrgId))) throw new ForbiddenError();

    const users = await prisma.user.findMany({
      where: { subOrganisations: { some: { id: subOrgId } } },
      include: USER_DEFAULT_INCLUDE,
    });

    return users;
  }

  /**
   * Get user by User ID.
   * @param reqUser requesting user
   * @param id User ID
   * @returns User
   */
  static async getUser(reqUser: FullUser, id: string) {
    const user = await prisma.user.findUnique({
      where: { id },
      include: USER_DEFAULT_INCLUDE,
    });

    if (!user) throw new NotFoundError();
    if (!canSeeOrgUsers(reqUser, user.organisationId!))
      throw new ForbiddenError();
    if (!canEditUser(reqUser, user)) return user;

    return UserController.withOwnKcStatus(user);
  }

  /**
   * Get user by KeyCloak ID.
   * @param id user ID in Keycloak
   * @returns User
   */
  static async getUserByKC(id: string) {
    const user = await prisma.user.findUnique({
      where: { kcId: id },
      include: USER_DEFAULT_INCLUDE,
    });

    return user;
  }

  /**
   * Update user by ID. NOT used to update password.
   * Name and email are synced to Keycloak first, so a failing sync leaves both sides unchanged.
   * @param reqUser requesting user
   * @param id user ID
   * @param data the update
   * @returns User
   */
  static async update(reqUser: FullUser, id: string, data: UserUpdateRequest) {
    const user = await prisma.user.findUnique({
      where: { id },
      include: USER_DEFAULT_INCLUDE,
    });

    if (!user) throw new NotFoundError();
    if (!canEditUser(reqUser, user, data))
      throw new ForbiddenError('Dieses Update ist nicht erlaubt');

    const { organisationId, subOrganisationIds, ...fields } = data;
    if (
      data.role !== undefined ||
      organisationId !== undefined ||
      subOrganisationIds !== undefined
    )
      await UserController.assertValidScope(
        data.role ?? user.role,
        organisationId === undefined ? user.organisationId : organisationId,
        subOrganisationIds ?? user.subOrganisations.map((so) => so.id)
      );

    const kcUpdate: UserRepresentation = {};
    if (data.email) kcUpdate.email = data.email;
    if (data.firstName !== undefined) kcUpdate.firstName = data.firstName ?? '';
    if (data.lastName !== undefined) kcUpdate.lastName = data.lastName ?? '';

    if (Object.keys(kcUpdate).length > 0) {
      const adminClient = await getAdminClient();
      await adminClient.users.update({ id: user.kcId }, kcUpdate);
    }

    const update = await prisma.user.update({
      where: { id },
      data: {
        ...fields,
        organisation:
          organisationId === undefined
            ? undefined
            : organisationId
              ? { connect: { id: organisationId } }
              : { disconnect: true },
        subOrganisations: subOrganisationIds && {
          set: subOrganisationIds.map((id) => ({ id })),
        },
      },
      include: USER_DEFAULT_INCLUDE,
    });

    await UserController.dropKeysAfterRescope(reqUser, user, update);

    return update;
  }

  /**
   * Grants belong to an organisation and a role that reads personal data. When either changes,
   * the user's grants go; the key pair stays as long as the new role still uses one.
   */
  private static async dropKeysAfterRescope(
    reqUser: FullUser,
    before: FullUser,
    after: FullUser
  ) {
    const orgChanged = before.organisationId !== after.organisationId;
    const lostKeyRole = roleNeedsKeys(before.role) && !roleNeedsKeys(after.role);
    if (!orgChanged && !lostKeyRole) return;
    await KeyController.removeUserKeys(
      reqUser,
      after.id,
      before.organisationId,
      roleNeedsKeys(after.role)
    );
  }

  /**
   * Makes sure role, organisation and suborganisations of a user fit together - the scoped data
   * access relies on this, e.g. a suborganisation of another org would expose that org's cases.
   */
  private static async assertValidScope(
    role: Role,
    organisationId: string | null | undefined,
    subOrganisationIds: string[]
  ) {
    if (
      (ROLES_WITHOUT_ORG as readonly Role[]).includes(role) &&
      (organisationId || subOrganisationIds.length > 0)
    )
      throw new BadRequestError(
        'Admins und Controller dürfen keiner Organisation zugewiesen sein'
      );
    if (
      (ROLES_REQUIRING_ORG as readonly Role[]).includes(role) &&
      !organisationId
    )
      throw new BadRequestError('Diese Rolle benötigt eine Organisation');
    if (role === Role.SubOrgCoordinator && subOrganisationIds.length === 0)
      throw new BadRequestError('Diese Rolle benötigt eine Unterorganisation');
    if (subOrganisationIds.length === 0) return;

    const ids = [...new Set(subOrganisationIds)];
    const matching = organisationId
      ? await prisma.subOrganisation.count({
          where: { id: { in: ids }, organisationId },
        })
      : 0;
    if (matching !== ids.length)
      throw new BadRequestError(
        'Unterorganisationen müssen zur Organisation des Benutzers gehören'
      );
  }

  /**
   * Creates a user in Keycloak and the app DB, so role and organisation are set before the
   * first login. An existing Keycloak account with the same email (e.g. created in the Keycloak
   * console) is linked instead of duplicated - but only by admins, and without onboarding: the
   * account may be in use already, so its credentials and required actions stay untouched.
   * Org managers get a conflict instead, they must not take over accounts outside the app.
   * @param reqUser requesting user, must be allowed to manage users
   * @param data the new user
   * @returns the new user, whether an existing account was linked, and the temporary password
   * if that onboarding was chosen for a new account
   */
  static async create(
    reqUser: FullUser,
    data: UserCreateRequest
  ): Promise<UserWithTempPassword> {
    if (!canCreateUser(reqUser, data))
      throw new ForbiddenError(
        'Nur Admins, OrgController und OrgCoordinator können User erstellen'
      );
    await UserController.assertValidScope(
      data.role,
      data.organisationId,
      data.subOrganisationIds
    );

    if (await prisma.user.findUnique({ where: { email: data.email } }))
      throw new ConflictError(
        'Ein Benutzer mit dieser E-Mail-Adresse existiert bereits'
      );

    const adminClient = await getAdminClient();
    const existing = (
      await adminClient.users.find({ email: data.email, exact: true })
    )[0];
    if (existing && (await UserController.getUserByKC(existing.id!)))
      throw new ConflictError(
        'Dieses Keycloak-Konto ist bereits mit einem Benutzer verknüpft'
      );
    if (existing && !canManageAllUsers(reqUser))
      throw new ConflictError(
        'Für diese E-Mail-Adresse existiert bereits ein Keycloak-Konto. Nur Admins können es verknüpfen.'
      );

    const kcId =
      existing?.id ??
      (
        await adminClient.users.create({
          username: data.email,
          email: data.email,
          firstName: data.firstName,
          lastName: data.lastName,
          enabled: true,
        })
      ).id;

    let user: FullUser | undefined;
    try {
      user = await prisma.user.create({
        data: {
          kcId,
          email: data.email,
          firstName: data.firstName,
          lastName: data.lastName,
          role: data.role,
          jobTitle: data.jobTitle ?? null,
          organisation: data.organisationId
            ? { connect: { id: data.organisationId } }
            : undefined,
          subOrganisations: {
            connect: data.subOrganisationIds.map((id) => ({ id })),
          },
        },
        include: USER_DEFAULT_INCLUDE,
      });

      // a linked account keeps its credentials, the admin can still reset them explicitly
      const tempPassword = existing
        ? undefined
        : await UserController.onboard(kcId, data.onboarding);
      return {
        ...(await UserController.withOwnKcStatus(user)),
        tempPassword,
        linkedExisting: !!existing,
      };
    } catch (e) {
      // keep both sides consistent: undo what this call created
      if (user)
        await prisma.user
          .delete({ where: { id: user.id } })
          .catch((err) => console.error('rollback of app user failed', err));
      if (!existing)
        await adminClient.users
          .del({ id: kcId })
          .catch((err) =>
            console.error('rollback of keycloak user failed', err)
          );
      throw e;
    }
  }

  /**
   * Starts a user's onboarding in Keycloak.
   * - invite: Keycloak emails a link to set a password and verify the email address
   * - tempPassword: sets a temporary password that must be changed on first login
   * @returns the temporary password, if one was set
   */
  private static async onboard(
    kcId: string,
    onboarding: 'invite' | 'tempPassword'
  ): Promise<string | undefined> {
    const adminClient = await getAdminClient();

    if (onboarding === 'invite') {
      await adminClient.users.update(
        { id: kcId },
        { requiredActions: INVITE_ACTIONS }
      );
      await adminClient.users.executeActionsEmail({
        id: kcId,
        actions: INVITE_ACTIONS,
        clientId: KC_CLIENT,
        redirectUri: `${FRONTEND_BASE_URL}/`,
        lifespan: INVITE_LIFESPAN_SECONDS,
      });
      return undefined;
    }

    const tempPassword = generateTempPassword();
    await adminClient.users.resetPassword({
      id: kcId,
      credential: { type: 'password', value: tempPassword, temporary: true },
    });
    // the admin vouches for the address, there is no invite mail to verify it
    await adminClient.users.update(
      { id: kcId },
      { emailVerified: true, requiredActions: ['UPDATE_PASSWORD'] }
    );
    return tempPassword;
  }

  private static async getManagedUser(reqUser: FullUser, id: string) {
    const user = await prisma.user.findUnique({
      where: { id },
      include: USER_DEFAULT_INCLUDE,
    });
    if (!user) throw new NotFoundError();
    if (!canEditUser(reqUser, user)) throw new ForbiddenError();
    return user;
  }

  /**
   * (Re)sends the invite email to set a password.
   * @param reqUser requesting user, must be allowed to manage users
   * @param id user ID
   */
  static async resendInvite(reqUser: FullUser, id: string) {
    const user = await UserController.getManagedUser(reqUser, id);
    await UserController.onboard(user.kcId, 'invite');
  }

  /**
   * Replaces the user's password with a new temporary one, to be changed on next login.
   * @param reqUser requesting user, must be allowed to manage users
   * @param id user ID
   * @returns the temporary password - it is not stored anywhere
   */
  static async issueTempPassword(reqUser: FullUser, id: string) {
    const user = await UserController.getManagedUser(reqUser, id);
    const tempPassword = await UserController.onboard(
      user.kcId,
      'tempPassword'
    );
    return { tempPassword: tempPassword! };
  }

  /**
   * Locks or unlocks the user's Keycloak account. Locked users can't log in; locking also ends
   * their sessions and deletes their key pair and grants.
   * @param reqUser requesting user, must be allowed to manage users
   * @param id user ID
   * @param request whether the account should be enabled
   */
  static async setEnabled(
    reqUser: FullUser,
    id: string,
    { enabled }: UserEnabledRequest
  ) {
    const user = await UserController.getManagedUser(reqUser, id);
    if (!enabled && user.id === reqUser.id)
      throw new BadRequestError('Das eigene Konto kann nicht gesperrt werden');

    const adminClient = await getAdminClient();
    await adminClient.users.update({ id: user.kcId }, { enabled });

    // A disabled user loses their keys for good: re-enabled, they enrol again and a
    // coordinator checks the new fingerprint before granting.
    if (!enabled) {
      try {
        await adminClient.users.logout({ id: user.kcId });
      } catch (err) {
        console.error('could not end keycloak sessions', err);
      }
      await KeyController.removeUserKeys(reqUser, user.id, user.organisationId);
    }

    return UserController.withOwnKcStatus(user);
  }

  /**
   * Create a new app user for an existing Keycloak account (auto-provisioning on first login)
   * @param data
   * @returns new user id
   */
  static async register(data: Prisma.UserCreateInput) {
    const user = await prisma.user.create({
      data: { ...data },
      include: USER_DEFAULT_INCLUDE,
    });
    return user;
  }

  /**
   * Deletes user by ID
   * @param requestingUser the user requesting the deletion
   * @param id user ID
   * @returns void
   */
  static async delete(requestingUser: FullUser, id: string) {
    if (!canManageAllUsers(requestingUser))
      throw new ForbiddenError('Only admins can delete users');
    const adminClient = await getAdminClient();
    const user = await prisma.user.delete({
      where: { id },
      include: USER_DEFAULT_INCLUDE,
    });
    await adminClient.users.del({ id: user.kcId });
    return user;
  }
}
