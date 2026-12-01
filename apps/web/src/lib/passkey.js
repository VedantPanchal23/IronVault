const decode = b64 => Uint8Array.from(atob(String(b64).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const encode = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export const passkeySupported = () => typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials

export async function createPasskeyCredential(options) {
  const cred = await navigator.credentials.create({
    publicKey: {
      ...options,
      challenge: decode(options.challenge),
      user: { ...options.user, id: decode(options.user.id) },
      excludeCredentials: (options.excludeCredentials || []).map(c => ({ ...c, id: decode(c.id) })),
    },
  })
  return {
    id: cred.id,
    rawId: encode(cred.rawId),
    type: cred.type,
    response: {
      attestationObject: encode(cred.response.attestationObject),
      clientDataJSON: encode(cred.response.clientDataJSON),
      transports: cred.response.getTransports?.() || [],
    },
  }
}

export async function getPasskeyAssertion(options) {
  const cred = await navigator.credentials.get({
    publicKey: {
      ...options,
      challenge: decode(options.challenge),
      allowCredentials: (options.allowCredentials || []).map(c => ({ ...c, id: decode(c.id) })),
    },
  })
  return {
    id: cred.id,
    rawId: encode(cred.rawId),
    type: cred.type,
    response: {
      authenticatorData: encode(cred.response.authenticatorData),
      clientDataJSON: encode(cred.response.clientDataJSON),
      signature: encode(cred.response.signature),
      userHandle: cred.response.userHandle ? encode(cred.response.userHandle) : null,
    },
  }
}
