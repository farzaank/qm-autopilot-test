import { ownPrivateConversation } from "../directory/person.ts";
import { isSystemActor, parseScopeId, scopeId, type ScopeId } from "../types.ts";
import type { CapabilityClaims } from "./capability-token.ts";

export interface SelfReadAudience {
  inOwnPrivate: boolean;
  roomScope?: ScopeId;
  internalRoom: boolean;
}

function internalDeliveryAudience(capability: CapabilityClaims): boolean {
  return (
    capability.internalAudience === true &&
    capability.audienceScopeId === capability.scopeId &&
    !capability.members?.some((member) => member.type !== "internal")
  );
}

export function selfReadAudience(
  capability: CapabilityClaims | null | undefined,
  principalId: string,
): SelfReadAudience {
  if (!capability) return { inOwnPrivate: true, internalRoom: false };
  const internalDelivery = internalDeliveryAudience(capability);
  const audience = capability.audienceScopeId ?? capability.destination?.audienceScopeId;
  if (internalDelivery && ownPrivateConversation(principalId, capability.scopeId, audience)) {
    return { inOwnPrivate: true, internalRoom: false };
  }
  const ownSystemScope = internalDelivery && isSystemActor(principalId) && audience === scopeId("personal", principalId);
  const isRoom = audience !== undefined && parseScopeId(audience).kind !== "personal";
  const roomScope = isRoom || ownSystemScope ? audience : undefined;
  return {
    inOwnPrivate: false,
    ...(roomScope ? { roomScope } : {}),
    internalRoom: internalDelivery && isRoom,
  };
}
