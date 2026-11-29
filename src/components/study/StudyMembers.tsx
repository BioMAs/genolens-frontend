"use client";

/**
 * Les membres d'une étude : inviter, changer un rôle, retirer.
 *
 * Le corps de `ProjectMembersModal`, sorti tel quel pour que le volet « People and activity » de
 * l'étude le montre en place, sans fenêtre ; la fenêtre l'enveloppe toujours. Deux retouches
 * seulement : le niveau des titres (sous le titre « Members » du volet, ils descendent d'un cran)
 * et des identifiants de champs uniques (`useId`), là où `email` et `role` étaient fixes.
 *
 * Les droits sont ceux de la fenêtre : inviter et agir sur un membre demandent d'être
 * propriétaire ou ADMIN de l'étude ; la page décide, elle, qui voit le volet des membres.
 */

import { useId, useState } from "react";
import {
  useProjectMembers,
  useInviteProjectMember,
  useUpdateProjectMember,
  useRemoveProjectMember,
} from "@/hooks/useProjectMembers";
import { UserRole, ProjectMember } from "@/types/project-member";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle } from "lucide-react";

interface StudyMembersProps {
  projectId: string;
  projectOwnerId: string;
  currentUserId: string;
  /** `h3` dans une fenêtre (sous son titre `h2`) ; `h4` sous le titre « Members » du volet. */
  headingLevel?: "h3" | "h4";
}

export default function StudyMembers({
  projectId,
  projectOwnerId,
  currentUserId,
  headingLevel = 'h3',
}: StudyMembersProps) {
  const Heading = headingLevel;
  const emailId = useId();
  const roleId = useId();
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<UserRole>(UserRole.USER);

  const { data: membersData, isLoading } = useProjectMembers(projectId);
  const inviteMember = useInviteProjectMember(projectId);
  const removeMember = useRemoveProjectMember(projectId);

  const isOwner = currentUserId === projectOwnerId;
  const currentMember = membersData?.members?.find((m) => m.user_id === currentUserId);
  const isProjectAdmin = isOwner || currentMember?.access_level === UserRole.ADMIN;

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!inviteEmail.trim()) {
      alert("Please enter an email address");
      return;
    }

    try {
      await inviteMember.mutateAsync({
        user_email: inviteEmail,
        access_level: inviteRole,
      });
      setInviteEmail("");
      alert("Member invited successfully");
    } catch (error: unknown) {
      if (error instanceof Error) {
        alert(`Failed to invite member: ${error.message}`);
      } else {
        alert("Failed to invite member");
      }
    }
  };

  const handleRemove = async (userId: string) => {
    if (!confirm("Are you sure you want to remove this member?")) return;

    try {
      await removeMember.mutateAsync(userId);
      alert("Member removed successfully");
    } catch (error: unknown) {
      if (error instanceof Error) {
        alert(`Failed to remove member: ${error.message}`);
      } else {
        alert("Failed to remove member");
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Invite Section - Project Admins Only */}
      {isProjectAdmin && (
        <div className="border-b pb-4">
          <Heading className="text-title mb-3">Invite Member</Heading>
          <form onSubmit={handleInvite} className="space-y-3">
            <div>
              <Label htmlFor={emailId}>Email Address</Label>
              <Input
                id={emailId}
                type="email"
                placeholder="user@example.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
              />
            </div>

            <div>
              <Label htmlFor={roleId}>Role</Label>
              <select
                id={roleId}
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 border rounded-sm"
              >
                <option value={UserRole.USER}>User (View & Analyze)</option>
                <option value={UserRole.ADMIN}>Admin (Full Access)</option>
              </select>
            </div>

            <Button
              type="submit"
              disabled={inviteMember.isPending}
              className="w-full"
            >
              {inviteMember.isPending ? "Inviting..." : "Send Invitation"}
            </Button>
          </form>

          {/* Note about email invitation */}
          <p className="mt-2 flex items-start gap-2 text-body-sm text-secondary">
            <AlertTriangle className="mt-1 h-4 w-4 shrink-0 text-warning-ink" aria-hidden />
            Note: Email-based invitation is not yet fully implemented.
            The user must already have an account in the system.
          </p>
        </div>
      )}

      {/* Members List */}
      <div>
        <Heading className="text-title mb-3">Current Members</Heading>

        {isLoading ? (
          <p className="text-secondary">Loading members...</p>
        ) : membersData && membersData.members.length > 0 ? (
          <div className="space-y-2">
            {membersData.members.map((member) => (
              <MemberRow
                key={member.user_id}
                member={member}
                projectId={projectId}
                isOwner={isProjectAdmin}
                projectOwnerId={projectOwnerId}
                onRemove={handleRemove}
              />
            ))}
          </div>
        ) : (
          <p className="text-secondary">No members yet. Invite someone to collaborate!</p>
        )}
      </div>
    </div>
  );
}

/**
 * MemberRow - Single member display with actions.
 */
function MemberRow({
  member,
  projectId,
  isOwner,
  projectOwnerId,
  onRemove,
}: {
  member: ProjectMember;
  projectId: string;
  isOwner: boolean;
  projectOwnerId: string;
  onRemove: (userId: string) => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [newRole, setNewRole] = useState<UserRole>(member.access_level);
  const updateMember = useUpdateProjectMember(projectId, member.user_id);

  const isProjectOwner = member.user_id === projectOwnerId;

  const handleUpdateRole = async () => {
    try {
      await updateMember.mutateAsync({ access_level: newRole });
      setIsEditing(false);
      alert("Member role updated successfully");
    } catch (error: unknown) {
      if (error instanceof Error) {
        alert(`Failed to update role: ${error.message}`);
      } else {
        alert("Failed to update role");
      }
    }
  };

  return (
    <div className="flex items-center justify-between p-3 border rounded-sm bg-surface-2">
      <div className="flex-1">
        <p className="font-medium">
          {member.user_email || `User ${member.user_id.slice(0, 8)}...`}
        </p>
        <div className="flex items-center gap-2 mt-1">
          {isProjectOwner ? (
            <Badge variant="neutral">Owner</Badge>
          ) : isEditing ? (
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as UserRole)}
              className="px-2 py-1 text-body-sm border rounded-sm"
            >
              <option value={UserRole.USER}>User</option>
              <option value={UserRole.ADMIN}>Admin</option>
            </select>
          ) : (
            <Badge variant={member.access_level === UserRole.ADMIN ? "accent" : "neutral"}>
              {member.access_level}
            </Badge>
          )}
        </div>
      </div>

      {/* Actions - Owner only, cannot edit self */}
      {isOwner && !isProjectOwner && (
        <div className="flex gap-2">
          {isEditing ? (
            <>
              <Button
                size="sm"
                onClick={handleUpdateRole}
                disabled={updateMember.isPending}
              >
                Save
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsEditing(false)}
              >
                Cancel
              </Button>
            </>
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsEditing(true)}
              >
                Edit Role
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => onRemove(member.user_id)}
              >
                Remove
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
