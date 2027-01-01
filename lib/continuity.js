// 任务连续性：同一会话、同一目标下记住已经选过的场景。
// 适配自 DSH-ParallaxWish（MIT，commit 80c02b25）decisions.js，只保留会话内存里的任务记忆，不含其品牌与工具名。
// 只在内存里按 session 对象隔离，不落盘、不跨会话；以前的选择永远不授予授权（authorized 恒为 false）。
import { randomUUID } from 'node:crypto'

const taskLimit = 4
const decisionLimit = 8
const labelLimit = 80
const idPattern = /^[a-f0-9-]{36}$/
const dimensionPattern = /^[a-z][a-z0-9_]{0,30}$/
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)

export function parseFlow(flow) {
  if (flow === undefined) return null
  if (!record(flow) || !['start', 'continue', 'close'].includes(flow.action)) throw Error('任务选项无效')
  const fields = flow.action === 'start' ? ['action'] : flow.action === 'close' ? ['action', 'taskId'] : ['action', 'taskId', 'revise']
  if (Object.keys(flow).some(key => !fields.includes(key))) throw Error('任务选项里有不认识的内容')
  if (flow.action !== 'start' && (typeof flow.taskId !== 'string' || !idPattern.test(flow.taskId))) throw Error('找不到对应的任务')
  if (flow.revise !== undefined && (typeof flow.revise !== 'string' || !dimensionPattern.test(flow.revise))) throw Error('请只指定一个要改的决定')
  return flow
}

export function createDecisionStore() {
  const scopes = new WeakMap()
  return {
    get(session, id) { return scopes.get(session)?.get(id) },
    open(session, goal, label) {
      if (label.trim().length > labelLimit) return null
      let tasks = scopes.get(session)
      if (!tasks) scopes.set(session, tasks = new Map())
      if (tasks.size >= taskLimit) return null
      const task = { id: randomUUID(), goal: goal.trim(), choices: new Map() }
      tasks.set(task.id, task)
      return task
    },
    close(session, id) { return scopes.get(session)?.delete(id) ?? false },
    save(task, dimension, label) {
      const choice = label.trim()
      if (choice.length > labelLimit || (task.choices.size >= decisionLimit && !task.choices.has(dimension))) return false
      task.choices.set(dimension, choice)
      return true
    },
    // 复问后用户改回“暂时拿不准”：这个场景不再算已选，旧选择不能继续沿用。
    forget(task, dimension) { return task.choices.delete(dimension) },
    view(task) { return { taskId: task.id, choices: [...task.choices].map(([id, label]) => ({ id, label })) } },
  }
}
