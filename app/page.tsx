'use client'

import { useState, useRef, useEffect } from 'react'
import { callAIAgent, uploadFiles } from '@/lib/aiAgent'
import { copyToClipboard } from '@/lib/clipboard'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Loader2, X, Upload, FileText, Send, Copy, Plus, ChevronDown, ChevronUp, Search } from 'lucide-react'

// TypeScript interfaces from test response
interface KnowledgeSearchResult {
  answer: string
  sources: Source[]
  context_maintained: boolean
  query_understood: string
}

interface Source {
  passage: string
  page_number?: number
  document_name?: string
  citation_id?: number
}

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  sources?: Source[]
  timestamp: Date
  query_understood?: string
}

interface UploadedDocument {
  id: string
  name: string
  size: number
  pages?: number
  uploadedAt: Date
  asset_id: string
}

const AGENT_ID = '69827917c1ca23b545fa0c80'
const KNOWLEDGE_BASE_ID = '698279063baf38c4fa584a7a'
const MAX_FILE_SIZE = 50 * 1024 * 1024 // 50MB

export default function Home() {
  // State
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [inputValue, setInputValue] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [documents, setDocuments] = useState<UploadedDocument[]>([])
  const [isUploading, setIsUploading] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [expandedCitations, setExpandedCitations] = useState<string[]>([])
  const [sessionId] = useState(() => `session-${Date.now()}`)
  const [sidebarOpen, setSidebarOpen] = useState(true)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const chatContainerRef = useRef<HTMLDivElement>(null)

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Handle file upload
  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return

    const validFiles: File[] = []
    const errors: string[] = []

    Array.from(files).forEach(file => {
      if (file.type !== 'application/pdf') {
        errors.push(`${file.name}: Only PDF files are supported`)
        return
      }
      if (file.size > MAX_FILE_SIZE) {
        errors.push(`${file.name}: File exceeds 50MB limit`)
        return
      }
      validFiles.push(file)
    })

    if (validFiles.length === 0) {
      alert(errors.join('\n'))
      return
    }

    setIsUploading(true)

    try {
      const result = await uploadFiles(validFiles)

      if (result.success) {
        const newDocs = result.files
          .filter(f => f.success)
          .map(f => ({
            id: f.asset_id,
            name: f.file_name,
            size: validFiles.find(vf => vf.name === f.file_name)?.size || 0,
            uploadedAt: new Date(),
            asset_id: f.asset_id,
          }))

        setDocuments(prev => [...prev, ...newDocs])
      } else {
        alert(`Upload failed: ${result.error || 'Unknown error'}`)
      }
    } catch (error) {
      alert(`Upload error: ${error instanceof Error ? error.message : 'Unknown error'}`)
    } finally {
      setIsUploading(false)
    }
  }

  // Drag and drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    handleFileUpload(e.dataTransfer.files)
  }

  // Delete document
  const handleDeleteDocument = (docId: string) => {
    setDocuments(prev => prev.filter(d => d.id !== docId))
  }

  // Send message
  const handleSendMessage = async () => {
    if (!inputValue.trim() || isLoading) return

    const userMessage: ChatMessage = {
      id: `msg-${Date.now()}`,
      role: 'user',
      content: inputValue.trim(),
      timestamp: new Date(),
    }

    setMessages(prev => [...prev, userMessage])
    setInputValue('')
    setIsLoading(true)

    try {
      const assetIds = documents.map(d => d.asset_id)
      const result = await callAIAgent(userMessage.content, AGENT_ID, {
        session_id: sessionId,
        assets: assetIds.length > 0 ? assetIds : undefined,
      })

      if (result.success && result.response.status === 'success') {
        const data = result.response.result as KnowledgeSearchResult

        const assistantMessage: ChatMessage = {
          id: `msg-${Date.now()}-assistant`,
          role: 'assistant',
          content: data.answer || 'No answer provided',
          sources: data.sources || [],
          query_understood: data.query_understood,
          timestamp: new Date(),
        }

        setMessages(prev => [...prev, assistantMessage])
      } else {
        const errorMessage: ChatMessage = {
          id: `msg-${Date.now()}-error`,
          role: 'assistant',
          content: `Error: ${result.response.message || result.error || 'Failed to get response'}`,
          timestamp: new Date(),
        }
        setMessages(prev => [...prev, errorMessage])
      }
    } catch (error) {
      const errorMessage: ChatMessage = {
        id: `msg-${Date.now()}-error`,
        role: 'assistant',
        content: `Error: ${error instanceof Error ? error.message : 'Unknown error'}`,
        timestamp: new Date(),
      }
      setMessages(prev => [...prev, errorMessage])
    } finally {
      setIsLoading(false)
    }
  }

  // Handle Enter key
  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSendMessage()
    }
  }

  // New chat
  const handleNewChat = () => {
    setMessages([])
    setExpandedCitations([])
  }

  // Toggle citation expansion
  const toggleCitation = (messageId: string) => {
    setExpandedCitations(prev =>
      prev.includes(messageId)
        ? prev.filter(id => id !== messageId)
        : [...prev, messageId]
    )
  }

  // Format file size
  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes'
    const k = 1024
    const sizes = ['Bytes', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i]
  }

  // Format timestamp
  const formatTime = (date: Date) => {
    return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  }

  // Copy message
  const handleCopyMessage = async (content: string) => {
    await copyToClipboard(content)
  }

  // Parse answer with citation markers
  const parseAnswerWithCitations = (answer: string) => {
    const parts = answer.split(/(\[\d+\])/)
    return parts.map((part, index) => {
      const match = part.match(/\[(\d+)\]/)
      if (match) {
        return (
          <span
            key={index}
            className="inline-flex items-center justify-center w-5 h-5 text-xs font-medium text-white bg-indigo-600 rounded-full ml-0.5 mr-0.5 cursor-pointer hover:bg-indigo-700"
          >
            {match[1]}
          </span>
        )
      }
      return <span key={index}>{part}</span>
    })
  }

  return (
    <div className="flex h-screen bg-white overflow-hidden">
      {/* Left Sidebar - Document Management */}
      <div
        className={`${
          sidebarOpen ? 'w-64' : 'w-0'
        } border-r border-slate-200 flex flex-col transition-all duration-300 overflow-hidden`}
      >
        <div className="p-4 border-b border-slate-200 flex-shrink-0">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-slate-900">Documents</h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          {/* Upload Dropzone */}
          <div
            className={`border-2 border-dashed rounded-lg p-4 text-center cursor-pointer transition-colors ${
              isDragging
                ? 'border-indigo-500 bg-indigo-50'
                : 'border-slate-300 hover:border-indigo-400 hover:bg-slate-50'
            }`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            {isUploading ? (
              <div className="flex flex-col items-center gap-2">
                <Loader2 className="h-8 w-8 text-indigo-600 animate-spin" />
                <p className="text-sm text-slate-600">Uploading...</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <Upload className="h-8 w-8 text-slate-400" />
                <p className="text-sm text-slate-600">Drop PDFs here</p>
                <p className="text-xs text-slate-400">or click to browse</p>
                <p className="text-xs text-slate-400">Max 50MB</p>
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf"
            multiple
            className="hidden"
            onChange={e => handleFileUpload(e.target.files)}
          />
        </div>

        {/* Document List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {documents.length === 0 ? (
            <div className="text-center py-8">
              <FileText className="h-12 w-12 text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-500">No documents uploaded</p>
            </div>
          ) : (
            documents.map(doc => (
              <Card key={doc.id} className="group hover:shadow-md transition-shadow">
                <CardContent className="p-3">
                  <div className="flex items-start gap-2">
                    <FileText className="h-5 w-5 text-indigo-600 flex-shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate" title={doc.name}>
                        {doc.name}
                      </p>
                      <p className="text-xs text-slate-500">{formatFileSize(doc.size)}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="opacity-0 group-hover:opacity-100 transition-opacity h-6 w-6 p-0"
                      onClick={() => handleDeleteDocument(doc.id)}
                    >
                      <X className="h-4 w-4 text-slate-400 hover:text-red-600" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="border-b border-slate-200 p-4 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            {!sidebarOpen && (
              <Button variant="ghost" size="sm" onClick={() => setSidebarOpen(true)}>
                <FileText className="h-5 w-5" />
              </Button>
            )}
            <div className="flex items-center gap-2">
              <Search className="h-6 w-6 text-indigo-600" />
              <h1 className="text-xl font-bold text-slate-900">Knowledge Search</h1>
            </div>
          </div>

          {messages.length > 0 && (
            <Button variant="outline" size="sm" onClick={handleNewChat}>
              <Plus className="h-4 w-4 mr-2" />
              New Chat
            </Button>
          )}
        </div>

        {/* Chat Messages */}
        <div ref={chatContainerRef} className="flex-1 overflow-y-auto p-6 space-y-6">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <div className="max-w-md">
                <div className="w-16 h-16 bg-indigo-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Search className="h-8 w-8 text-indigo-600" />
                </div>
                <h2 className="text-2xl font-bold text-slate-900 mb-2">
                  Welcome to Knowledge Search
                </h2>
                <p className="text-slate-600 mb-6">
                  Upload PDF documents and ask questions to get accurate answers with source citations.
                </p>
                <div className="grid grid-cols-1 gap-2 text-left">
                  <div className="flex items-start gap-2 text-sm text-slate-600">
                    <Upload className="h-5 w-5 text-indigo-600 flex-shrink-0" />
                    <span>Upload PDFs to build your knowledge base</span>
                  </div>
                  <div className="flex items-start gap-2 text-sm text-slate-600">
                    <Search className="h-5 w-5 text-indigo-600 flex-shrink-0" />
                    <span>Ask questions about your documents</span>
                  </div>
                  <div className="flex items-start gap-2 text-sm text-slate-600">
                    <FileText className="h-5 w-5 text-indigo-600 flex-shrink-0" />
                    <span>Get answers with source citations</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <>
              {messages.map(message => (
                <div
                  key={message.id}
                  className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-3xl ${
                      message.role === 'user' ? 'w-auto' : 'w-full'
                    }`}
                  >
                    {/* Message Bubble */}
                    <div
                      className={`group relative rounded-lg p-4 ${
                        message.role === 'user'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-900'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                          {message.role === 'assistant' ? (
                            <div className="prose prose-sm max-w-none">
                              {parseAnswerWithCitations(message.content)}
                            </div>
                          ) : (
                            <p className="text-sm whitespace-pre-wrap">{message.content}</p>
                          )}
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          className={`opacity-0 group-hover:opacity-100 transition-opacity h-6 w-6 p-0 flex-shrink-0 ${
                            message.role === 'user'
                              ? 'text-white hover:bg-indigo-700'
                              : 'text-slate-600 hover:bg-slate-200'
                          }`}
                          onClick={() => handleCopyMessage(message.content)}
                        >
                          <Copy className="h-3 w-3" />
                        </Button>
                      </div>

                      {/* Timestamp */}
                      <p
                        className={`text-xs mt-2 ${
                          message.role === 'user' ? 'text-indigo-200' : 'text-slate-500'
                        }`}
                      >
                        {formatTime(message.timestamp)}
                      </p>
                    </div>

                    {/* Citations Panel */}
                    {message.role === 'assistant' && message.sources && message.sources.length > 0 && (
                      <div className="mt-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-xs text-slate-600 hover:text-slate-900"
                          onClick={() => toggleCitation(message.id)}
                        >
                          {expandedCitations.includes(message.id) ? (
                            <>
                              <ChevronUp className="h-3 w-3 mr-1" />
                              Hide {message.sources.length} source{message.sources.length > 1 ? 's' : ''}
                            </>
                          ) : (
                            <>
                              <ChevronDown className="h-3 w-3 mr-1" />
                              Show {message.sources.length} source{message.sources.length > 1 ? 's' : ''}
                            </>
                          )}
                        </Button>

                        {expandedCitations.includes(message.id) && (
                          <div className="mt-2 space-y-2">
                            {message.sources.map((source, index) => (
                              <Card key={index} className="bg-slate-50">
                                <CardContent className="p-3">
                                  <div className="flex items-start gap-2">
                                    <span className="inline-flex items-center justify-center w-5 h-5 text-xs font-medium text-white bg-indigo-600 rounded-full flex-shrink-0">
                                      {index + 1}
                                    </span>
                                    <div className="flex-1">
                                      <p className="text-sm text-slate-700">{source.passage}</p>
                                      {(source.page_number || source.document_name) && (
                                        <p className="text-xs text-slate-500 mt-1">
                                          {source.document_name}
                                          {source.page_number && ` - Page ${source.page_number}`}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                </CardContent>
                              </Card>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {/* Loading Indicator */}
              {isLoading && (
                <div className="flex justify-start">
                  <div className="bg-slate-100 rounded-lg p-4">
                    <div className="flex items-center gap-2">
                      <Loader2 className="h-4 w-4 text-indigo-600 animate-spin" />
                      <p className="text-sm text-slate-600">Searching knowledge base...</p>
                    </div>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </>
          )}
        </div>

        {/* Input Bar */}
        <div className="border-t border-slate-200 p-4 flex-shrink-0 bg-white">
          <div className="max-w-4xl mx-auto">
            <div className="flex items-end gap-2">
              <div className="flex-1 relative">
                <Input
                  value={inputValue}
                  onChange={e => setInputValue(e.target.value)}
                  onKeyPress={handleKeyPress}
                  placeholder="Ask anything about your documents..."
                  className="pr-12 min-h-[44px] resize-none"
                  disabled={isLoading}
                />
              </div>
              <Button
                onClick={handleSendMessage}
                disabled={!inputValue.trim() || isLoading}
                className="bg-indigo-600 hover:bg-indigo-700 h-11"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </div>
            {documents.length === 0 && (
              <p className="text-xs text-slate-500 mt-2">
                Upload documents to start searching
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
