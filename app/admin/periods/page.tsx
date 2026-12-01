'use client'

import { useEffect, useState } from 'react'
import PeriodForm from '@/components/PeriodForm'
import { LinkGeneratorModal } from '@/components/LinkGeneratorModal'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import ConfirmDialog from '@/components/ConfirmDialog'
import { readJson } from '@/components/teacher-data'
import { Button } from '@/components/ui/button'
import { Plus, Edit, Power, Calendar, Users, Link as LinkIcon, Trash2 } from 'lucide-react'

interface Period {
  id: number
  name: string
  startDate: string
  endDate: string
  isActive: boolean
  subjects: { id: number, name: string }[]
  _count?: {
    questions: number
    submissions: number
  }
}

export default function PeriodsPage() {
  const [periods, setPeriods] = useState<Period[]>([])
  const [deleting, setDeleting] = useState<Period | null>(null)
  const [loading, setLoading] = useState(true)
  const [actionError, setActionError] = useState('')
  const [error, setError] = useState('')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showLinkGenerator, setShowLinkGenerator] = useState<number | null>(null)
  const [editing, setEditing] = useState<Period | null>(null)

  useEffect(() => {
    fetchPeriods()

  }, [])

  async function fetchPeriods() {
    try {

      const res = await fetch('/api/admin/periods')

      if (!res.ok) {
        throw new Error('Failed to fetch periods')
      }

      const data = await res.json()
      setPeriods(data)
    } catch (err) {
      console.error('Error fetching periods:', err)
      setError('加载调研期列表失败')
    } finally {
      setLoading(false)
    }
  }

  async function togglePeriodStatus(periodId: number, currentStatus: boolean) {
    setActionError('')
    try {

      const res = await fetch(`/api/admin/periods/${periodId}`, {
        method: 'PATCH',
        headers: {

          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ isActive: !currentStatus })
      })

      if (!res.ok) {
        throw new Error('Failed to toggle period status')
      }

      // 刷新列表
      fetchPeriods()
    } catch (err) {
      console.error('Error toggling period:', err)
      setActionError('切换状态失败')
    }
  }

  async function handleDeletePeriod(periodId: number) {
    await readJson(`/api/admin/periods/${periodId}`, { method: 'DELETE' })
    await fetchPeriods()
  }

  // 日期输入框要的是北京时间的 YYYY-MM-DD
  function schoolDate(dateString: string) {
    return new Date(dateString).toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
  }

  function formatDate(dateString: string) {
    return new Date(dateString).toLocaleDateString('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    })
  }

  return (
    <>
      <div className="space-y-6">
        {deleting && <ConfirmDialog title="删除调研期" confirmLabel="确认删除" destructive
          onConfirm={() => handleDeletePeriod(deleting.id)} onClose={() => setDeleting(null)}>
          <p>删除“{deleting.name}”将一并删除以下数据，操作无法撤销。</p>
          <ul className="list-disc pl-5">
            <li>本调研期的所有题目</li>
            <li>本调研期的所有提交数据</li>
          </ul>
        </ConfirmDialog>}
        {/* 页面标题和操作 */}
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-3xl font-bold text-gray-900">调研期管理</h2>
            <p className="mt-2 text-gray-600">创建和管理调研期，配置学科和题目</p>
          </div>
          <Button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center space-x-2"
          >
            <Plus className="h-4 w-4" />
            <span>创建调研期</span>
          </Button>
        </div>

        {actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}

        {/* 调研期列表 */}
        {loading ? (
          <div className="text-center py-12">
            <div className="text-lg text-gray-600">加载中...</div>
          </div>
        ) : error ? (
          <div className="text-center py-12">
            <div className="text-lg text-red-600">{error}</div>
          </div>
        ) : periods.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <p className="text-gray-600">暂无调研期，点击上方按钮创建第一个调研期</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-6">
            {periods.map((period) => (
              <Card key={period.id} className={period.isActive ? 'border-green-500 border-2' : ''}>
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center space-x-3">
                        <CardTitle className="text-xl">{period.name}</CardTitle>
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-medium ${
                            period.isActive
                              ? 'bg-green-100 text-green-700'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {period.isActive ? '进行中' : '已关闭'}
                        </span>
                      </div>
                      <div className="flex items-center space-x-6 mt-3 text-sm text-gray-600">
                        <div className="flex items-center space-x-2">
                          <Calendar className="h-4 w-4" />
                          <span>
                            {formatDate(period.startDate)} - {formatDate(period.endDate)}
                          </span>
                        </div>
                        <div className="flex items-center space-x-2">
                          <Users className="h-4 w-4" />
                          <span>{period._count?.submissions || 0} 份提交</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => togglePeriodStatus(period.id, period.isActive)}
                        className="flex items-center space-x-2"
                      >
                        <Power className="h-4 w-4" />
                        <span>{period.isActive ? '关闭' : '开启'}</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEditing(period)
                        }}
                        className="flex items-center space-x-2"
                      >
                        <Edit className="h-4 w-4" />
                        <span>编辑</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setDeleting(period)}
                        className="flex items-center space-x-2 text-red-600 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                        <span>删除</span>
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <div>
                      <h4 className="text-sm font-medium text-gray-700 mb-2">学科列表</h4>
                      <div className="flex flex-wrap gap-2">
                        {period.subjects.map((subject) => (
                          <span
                            key={subject.id}
                            className="px-3 py-1 bg-blue-50 text-blue-700 rounded-full text-sm"
                          >
                            {subject.name}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center space-x-4 text-sm text-gray-600">
                      <span>题目数量: {period._count?.questions || 0}</span>
                      <span>•</span>
                      <a
                        href={`/admin/periods/${period.id}/questions`}
                        className="text-blue-600 hover:underline"
                      >
                        配置题目
                      </a>
                      <span>•</span>
                      <a
                        href={`/survey/${period.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:underline"
                      >
                        查看学生页面
                      </a>
                      <span>•</span>
                      <button
                        onClick={() => setShowLinkGenerator(period.id)}
                        className="text-blue-600 hover:underline flex items-center gap-1"
                      >
                        <LinkIcon className="h-3 w-3" />
                        生成链接
                      </button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* 创建调研期模态框 */}
        {(showCreateModal || editing) && (
          <PeriodForm
            periodId={editing?.id}
            initialData={editing ? {
              name: editing.name, isActive: editing.isActive, startDate: schoolDate(editing.startDate),
              endDate: schoolDate(editing.endDate), subjectIds: editing.subjects.map(s => s.id),
            } : undefined}
            onClose={() => { setEditing(null); setShowCreateModal(false) }}
            onSuccess={() => {
              fetchPeriods()
              setShowCreateModal(false)
            }}
          />
        )}

        {/* 链接生成器模态框 */}
        {showLinkGenerator !== null && (
          <LinkGeneratorModal
            periodId={showLinkGenerator}
            onClose={() => setShowLinkGenerator(null)}
          />
        )}
      </div>
    </>
  )
}
