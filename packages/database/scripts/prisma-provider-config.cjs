function resolvePrismaDatabaseUrl(provider, currentUrl) {
  if (provider === 'sqlite') {
    return currentUrl?.startsWith('file:') ? currentUrl : 'file:./dev.db';
  }
  if (provider === 'postgresql') {
    return /^postgres(ql)?:\\/\\//.test(currentUrl ?? '')
      ? currentUrl
      : 'postgresql://exchange:validation-only@127.0.0.1:5432/exchange?schema=public';
  }
  throw new Error('Unsupported Prisma provider: ' + provider);
}

module.exports = { resolvePrismaDatabaseUrl };
