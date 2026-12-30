// Vercel doesn't publish files here that start with an underscore

/** The id of the signed-in person who sent this request, or null. Throws if Supabase can't say. */
export async function signedInUser(request) {
  const { VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY } = process.env
  const authorization = request.headers.get('authorization')
  if (!authorization) return null
  const who = await fetch(`${VITE_SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: VITE_SUPABASE_ANON_KEY, Authorization: authorization },
  })
  if (who.status === 401 || who.status === 403) return null
  if (!who.ok) throw new Error(`Supabase answered ${who.status}`)
  return (await who.json()).id
}
