/** Number of lines that contain something other than whitespace. */
export function countNonBlankLines(text: string): number {
  return text.split('\n').filter((line) => line.trim() !== '').length;
}
