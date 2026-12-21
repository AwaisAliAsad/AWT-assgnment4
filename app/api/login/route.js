export async function POST(request) {
  const { password } = await request.json();
  if (password !== process.env.ADMIN_PASSWORD) {
    return Response.json({ error: 'wrong password' }, { status: 401 });
  }
  // The client keeps this token and sets the role cookie.
  return Response.json({ token: Buffer.from(`owner:${Date.now()}`).toString('base64'), role: 'owner' });
}
