/** Message renvoyé par une fonction serveur en cas de refus (à la place du message générique). */
export async function functionError(error: unknown): Promise<Error> {
  const context = (error as { context?: Response }).context;
  const body = await context?.json?.().catch(() => null);
  return new Error(typeof body?.error === "string" ? body.error : (error as Error).message);
}
