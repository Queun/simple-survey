export function formatTeacherName(name: string) {
  return name.endsWith('老师') || name.endsWith('教师') ? name : name + '老师'
}
