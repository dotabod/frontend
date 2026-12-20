export const withErrorHandling = async function withErrorHandling<T>(
  operation: () => Promise<T>,
  context: string,
  userId?: string,
): Promise<T | null> {
  try {
    return await operation()
  } catch (error) {
    const userContext = userId === undefined || userId === '' ? '' : ` for user ${userId}`
    console.error(`Error in ${context}${userContext}:`, error)
    // Optional: Log to monitoring service
    return null
  }
}
