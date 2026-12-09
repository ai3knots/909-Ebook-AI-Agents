'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { 
  SYSTEM_REGISTRY, 
  SystemItem, 
  RouteCategory, 
  DomainCategory, 
  HttpMethod,
  AccessLevel
} from '@/lib/systemRegistry';
import { 
  Search, 
  ExternalLink, 
  Copy, 
  Check, 
  Play, 
  Terminal, 
  Layers, 
  Globe, 
  ShieldCheck, 
  Cpu, 
  Code2, 
  FolderGit2, 
  X, 
  Activity, 
  RefreshCw,
  Sparkles,
  Info,
  Table as TableIcon,
  LayoutGrid,
  ChevronDown,
  ChevronUp,
  FileCode2,
  Lock,
  Zap,
  ArrowUpDown
} from 'lucide-react';

export default function SystemMapClient() {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<RouteCategory | 'all'>('all');
  const [selectedDomain, setSelectedDomain] = useState<DomainCategory | 'all'>('all');
  const [selectedMethod, setSelectedMethod] = useState<HttpMethod | 'all'>('all');
  const [selectedAccess, setSelectedAccess] = useState<AccessLevel | 'all'>('all');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

  // Sorting
  const [sortField, setSortField] = useState<'path' | 'name' | 'domain' | 'category'>('category');
  const [sortAsc, setSortAsc] = useState<boolean>(true);

  // Live Tester Modal State
  const [testerOpen, setTesterOpen] = useState(false);
  const [activeTestItem, setActiveTestItem] = useState<SystemItem | null>(null);
  const [testParamInput, setTestParamInput] = useState('');
  const [testLoading, setTestLoading] = useState(false);
  const [testResponse, setTestResponse] = useState<any>(null);
  const [testStatus, setTestStatus] = useState<number | null>(null);
  const [testDuration, setTestDuration] = useState<number | null>(null);

  // Statistics
  const stats = useMemo(() => {
    return {
      total: SYSTEM_REGISTRY.length,
      pages: SYSTEM_REGISTRY.filter((i) => i.category === 'page').length,
      apis: SYSTEM_REGISTRY.filter((i) => i.category === 'api').length,
      webhooks: SYSTEM_REGISTRY.filter((i) => i.category === 'webhook').length,
      actions: SYSTEM_REGISTRY.filter((i) => i.category === 'action').length,
      jobs: SYSTEM_REGISTRY.filter((i) => i.category === 'job').length,
    };
  }, []);

  // Filtered & Sorted Items
  const filteredItems = useMemo(() => {
    const list = SYSTEM_REGISTRY.filter((item) => {
      // Category filter
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false;
      }

      // Domain filter
      if (selectedDomain !== 'all' && item.domain !== selectedDomain) {
        return false;
      }

      // Method filter
      if (selectedMethod !== 'all' && !item.methods.includes(selectedMethod)) {
        return false;
      }

      // Access level filter
      if (selectedAccess !== 'all' && item.access !== selectedAccess) {
        return false;
      }

      // Search query filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const matchesName = item.name.toLowerCase().includes(query);
        const matchesPath = item.path.toLowerCase().includes(query);
        const matchesDesc = item.description.toLowerCase().includes(query);
        const matchesFile = item.filePath.toLowerCase().includes(query);
        return matchesName || matchesPath || matchesDesc || matchesFile;
      }

      return true;
    });

    list.sort((a, b) => {
      let valA = a[sortField] || '';
      let valB = b[sortField] || '';
      if (typeof valA === 'string') valA = valA.toLowerCase();
      if (typeof valB === 'string') valB = valB.toLowerCase();

      if (valA < valB) return sortAsc ? -1 : 1;
      if (valA > valB) return sortAsc ? 1 : -1;
      return 0;
    });

    return list;
  }, [searchQuery, selectedCategory, selectedDomain, selectedMethod, selectedAccess, sortField, sortAsc]);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleOpenTester = (item: SystemItem) => {
    setActiveTestItem(item);
    setTestParamInput('');
    setTestResponse(null);
    setTestStatus(null);
    setTestDuration(null);
    setTesterOpen(true);
  };

  const executeApiTest = async () => {
    if (!activeTestItem) return;
    setTestLoading(true);
    setTestResponse(null);
    setTestStatus(null);
    setTestDuration(null);

    const startTime = performance.now();
    let targetUrl = activeTestItem.path;

    if (testParamInput.trim()) {
      const sep = targetUrl.includes('?') ? '&' : '?';
      targetUrl = `${targetUrl}${sep}${testParamInput.trim()}`;
    }

    try {
      const res = await fetch(targetUrl, {
        method: activeTestItem.methods.includes('GET') ? 'GET' : 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const endTime = performance.now();
      setTestDuration(Math.round(endTime - startTime));
      setTestStatus(res.status);

      const contentType = res.headers.get('content-type');
      if (contentType && contentType.includes('application/json')) {
        const data = await res.json();
        setTestResponse(data);
      } else {
        const text = await res.text();
        setTestResponse(text);
      }
    } catch (err: any) {
      const endTime = performance.now();
      setTestDuration(Math.round(endTime - startTime));
      setTestStatus(500);
      setTestResponse({ error: err.message || 'Network request failed' });
    } finally {
      setTestLoading(false);
    }
  };

  const toggleSort = (field: 'path' | 'name' | 'domain' | 'category') => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  const getMethodBadge = (method: HttpMethod) => {
    switch (method) {
      case 'PAGE':
        return 'bg-purple-50 text-purple-700 border-purple-200';
      case 'ACTION':
        return 'bg-cyan-50 text-cyan-700 border-cyan-200';
      case 'GET':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'POST':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'PUT':
      case 'PATCH':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'DELETE':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      default:
        return 'bg-slate-50 text-slate-700 border-slate-200';
    }
  };

  const getAccessBadge = (access: SystemItem['access']) => {
    switch (access) {
      case 'Public':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'Admin / Protected':
        return 'bg-indigo-50 text-indigo-700 border-indigo-200';
      case 'Webhook Secret':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'Internal Tool':
        return 'bg-sky-50 text-sky-700 border-sky-200';
      case 'Diagnostic':
        return 'bg-rose-50 text-rose-700 border-rose-200';
    }
  };

  const categoryTabs = [
    { id: 'all', label: 'All Modules', count: stats.total, icon: Layers, color: 'text-amber-500' },
    { id: 'page', label: 'Direct Pages', count: stats.pages, icon: Globe, color: 'text-purple-500' },
    { id: 'api', label: 'Server APIs', count: stats.apis, icon: Code2, color: 'text-blue-500' },
    { id: 'webhook', label: 'Webhooks', count: stats.webhooks, icon: Activity, color: 'text-emerald-500' },
    { id: 'action', label: 'Server Actions', count: stats.actions, icon: Cpu, color: 'text-cyan-500' },
    { id: 'job', label: 'Inngest Jobs', count: stats.jobs, icon: Sparkles, color: 'text-indigo-500' },
  ] as const;

  return (
    <div className="space-y-6 pb-20">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200/80 pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 text-[11px] font-bold rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white tracking-wider uppercase shadow-sm">
              Architecture & Directory
            </span>
            <span className="text-xs text-slate-500 font-mono">3Knots AI Engine v2.4</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            System Map & API Directory
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Centralized index of direct frontend pages, server-side APIs, webhooks, and backend mutation modules.
          </p>
        </div>

        {/* Global Search and View Switcher */}
        <div className="flex items-center gap-3 w-full md:w-auto">
          <div className="relative flex-1 md:w-80">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search path, name, description, file..."
              className="w-full pl-9 pr-8 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 transition-all shadow-sm"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* View Toggle */}
          <div className="flex items-center bg-white border border-slate-200 rounded-xl p-1 shadow-sm shrink-0">
            <button
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                viewMode === 'table'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
              title="Table View"
            >
              <TableIcon size={15} />
              <span className="hidden sm:inline">Table</span>
            </button>
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                viewMode === 'grid'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
              title="Cards Grid View"
            >
              <LayoutGrid size={15} />
              <span className="hidden sm:inline">Cards</span>
            </button>
          </div>
        </div>
      </div>

      {/* Primary Category Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none border-b border-slate-200/80">
        {categoryTabs.map((tab) => {
          const isActive = selectedCategory === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setSelectedCategory(tab.id as any)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm whitespace-nowrap transition-all border ${
                isActive
                  ? 'bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 text-white border-transparent shadow-[0_4px_14px_rgba(245,158,11,0.3)]'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon size={16} className={isActive ? 'text-white' : tab.color} />
              <span>{tab.label}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-black ${
                  isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Secondary Filters Bar */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
        {/* Domain Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
          <span className="text-slate-600 font-bold uppercase tracking-wider pr-1 flex items-center gap-1 shrink-0">
            <FolderGit2 size={13} /> Domain:
          </span>
          {[
            'all',
            'Voice & Calls',
            'Chat & Messaging',
            'Leads & CRM',
            'Email & Proposals',
            'System & Admin',
            'Background Jobs',
          ].map((domain) => (
            <button
              key={domain}
              onClick={() => setSelectedDomain(domain as any)}
              className={`px-2.5 py-1 rounded-lg font-medium whitespace-nowrap transition-all ${
                selectedDomain === domain
                  ? 'bg-slate-900 text-white shadow-sm font-semibold'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {domain === 'all' ? 'All Domains' : domain}
            </button>
          ))}
        </div>

        {/* Method & Access Level Pickers */}
        <div className="flex items-center gap-3 shrink-0">
          {/* Method filter */}
          <div className="flex items-center gap-1">
            <span className="text-slate-600 font-bold uppercase tracking-wider pr-1">Method:</span>
            {(['all', 'PAGE', 'GET', 'POST', 'ACTION'] as const).map((method) => (
              <button
                key={method}
                onClick={() => setSelectedMethod(method)}
                className={`px-2 py-0.5 rounded-md font-mono font-bold text-[11px] transition-all ${
                  selectedMethod === method
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {method}
              </button>
            ))}
          </div>

          {/* Reset Filters button */}
          {(selectedCategory !== 'all' || selectedDomain !== 'all' || selectedMethod !== 'all' || selectedAccess !== 'all' || searchQuery) && (
            <button
              onClick={() => {
                setSelectedCategory('all');
                setSelectedDomain('all');
                setSelectedMethod('all');
                setSelectedAccess('all');
                setSearchQuery('');
              }}
              className="text-amber-600 hover:text-amber-700 font-bold text-xs underline underline-offset-2 ml-1"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Results Header Info */}
      <div className="flex items-center justify-between text-xs text-slate-600 px-1 font-medium">
        <div>
          Showing <span className="font-bold text-slate-900">{filteredItems.length}</span> of {SYSTEM_REGISTRY.length} items
          {searchQuery && (
            <span> matching &ldquo;<span className="font-bold text-amber-600">{searchQuery}</span>&rdquo;</span>
          )}
          {selectedCategory !== 'all' && (
            <span className="ml-1 text-slate-600">in category <span className="capitalize font-bold text-slate-800">{selectedCategory}</span></span>
          )}
        </div>
        <span className="text-slate-600 font-mono text-[11px]">Click row to expand parameters & payload</span>
      </div>

      {/* ========================================================= */}
      {/* TABLE VIEW (Primary Default) */}
      {/* ========================================================= */}
      {viewMode === 'table' && (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider select-none">
                  <th 
                    onClick={() => toggleSort('category')} 
                    className="py-3 px-4 cursor-pointer hover:bg-slate-100 transition-colors w-28"
                  >
                    <div className="flex items-center gap-1">
                      <span>Method</span>
                      <ArrowUpDown size={12} className="text-slate-400" />
                    </div>
                  </th>
                  <th 
                    onClick={() => toggleSort('path')} 
                    className="py-3 px-4 cursor-pointer hover:bg-slate-100 transition-colors"
                  >
                    <div className="flex items-center gap-1">
                      <span>Route / Path</span>
                      <ArrowUpDown size={12} className="text-slate-400" />
                    </div>
                  </th>
                  <th 
                    onClick={() => toggleSort('name')} 
                    className="py-3 px-4 cursor-pointer hover:bg-slate-100 transition-colors"
                  >
                    <div className="flex items-center gap-1">
                      <span>Name & Purpose</span>
                      <ArrowUpDown size={12} className="text-slate-400" />
                    </div>
                  </th>
                  <th 
                    onClick={() => toggleSort('domain')} 
                    className="py-3 px-4 cursor-pointer hover:bg-slate-100 transition-colors w-36"
                  >
                    <div className="flex items-center gap-1">
                      <span>Domain</span>
                      <ArrowUpDown size={12} className="text-slate-400" />
                    </div>
                  </th>
                  <th className="py-3 px-4 w-32">Access</th>
                  <th className="py-3 px-4 w-36">Source File</th>
                  <th className="py-3 px-4 text-right w-36">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredItems.map((item) => {
                  const isExpanded = expandedRowId === item.id;
                  const isCopied = copiedId === item.id;
                  const isPage = item.category === 'page';

                  return (
                    <React.Fragment key={item.id}>
                      <tr 
                        onClick={() => setExpandedRowId(isExpanded ? null : item.id)}
                        className={`hover:bg-amber-50/40 transition-colors cursor-pointer group ${
                          isExpanded ? 'bg-amber-50/30' : ''
                        }`}
                      >
                        {/* Method Badges */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1">
                            {item.methods.map((method) => (
                              <span
                                key={method}
                                className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-md border ${getMethodBadge(
                                  method
                                )}`}
                              >
                                {method}
                              </span>
                            ))}
                          </div>
                        </td>

                        {/* Route Path */}
                        <td className="py-3 px-4 font-mono font-semibold text-slate-800">
                          <div className="flex items-center gap-1.5 max-w-[280px] lg:max-w-[340px]">
                            <span className="truncate group-hover:text-amber-600 transition-colors" title={item.path}>
                              {item.path}
                            </span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopy(item.path, item.id);
                              }}
                              className="text-slate-400 hover:text-amber-600 p-0.5 rounded shrink-0 transition-colors"
                              title="Copy path"
                            >
                              {isCopied ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                            </button>
                          </div>
                        </td>

                        {/* Name & Description */}
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900 group-hover:text-slate-950">
                            {item.name}
                          </div>
                          <div className="text-[11px] text-slate-500 line-clamp-1 max-w-sm">
                            {item.description}
                          </div>
                        </td>

                        {/* Domain */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700">
                            {item.domain}
                          </span>
                        </td>

                        {/* Access */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${getAccessBadge(
                              item.access
                            )}`}
                          >
                            {item.access}
                          </span>
                        </td>

                        {/* Source File */}
                        <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px] text-slate-500">
                          <div 
                            className="truncate max-w-[130px] hover:text-slate-800" 
                            title={item.filePath}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopy(item.filePath, `${item.id}-file`);
                            }}
                          >
                            {copiedId === `${item.id}-file` ? (
                              <span className="text-emerald-600 font-bold">Copied!</span>
                            ) : (
                              item.filePath.split('/').slice(-2).join('/')
                            )}
                          </div>
                        </td>

                        {/* Actions */}
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                            {isPage && (
                              <Link
                                href={item.path.includes('[') ? item.path.replace(/\[.*?\]/, 'demo') : item.path}
                                target="_blank"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-50 text-purple-700 hover:bg-purple-100 font-bold text-xs transition-colors border border-purple-200"
                              >
                                <span>Open</span>
                                <ExternalLink size={11} />
                              </Link>
                            )}

                            {item.testable && (
                              <button
                                onClick={() => handleOpenTester(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold text-xs transition-colors border border-emerald-200"
                              >
                                <Play size={10} className="fill-emerald-600" />
                                <span>Ping</span>
                              </button>
                            )}

                            <button
                              onClick={() => setExpandedRowId(isExpanded ? null : item.id)}
                              className="p-1 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                              title={isExpanded ? 'Collapse' : 'Expand details'}
                            >
                              {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Expandable Detail Sub-Row */}
                      {isExpanded && (
                        <tr className="bg-slate-50/80 border-b border-slate-200">
                          <td colSpan={7} className="p-4 pl-6 text-xs text-slate-700">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                              <div className="space-y-1.5 md:col-span-2">
                                <div className="font-bold text-slate-900 uppercase tracking-wider text-[11px] flex items-center gap-1 text-amber-700">
                                  <Info size={13} /> Complete Functionality
                                </div>
                                <p className="text-slate-600 leading-relaxed text-xs">
                                  {item.description}
                                </p>

                                {item.params && item.params.length > 0 && (
                                  <div className="mt-2 text-xs font-mono bg-white border border-amber-200 rounded-lg p-2">
                                    <span className="font-bold text-amber-800">Parameters:</span>{' '}
                                    <span className="text-slate-700">{item.params.join(', ')}</span>
                                  </div>
                                )}

                                {item.payloadSummary && (
                                  <div className="mt-2 text-xs font-mono bg-white border border-slate-200 rounded-lg p-2">
                                    <span className="font-bold text-blue-800">Request Body:</span>{' '}
                                    <span className="text-slate-700">{item.payloadSummary}</span>
                                  </div>
                                )}
                              </div>

                              <div className="space-y-2 border-t md:border-t-0 md:border-l border-slate-200 pt-3 md:pt-0 md:pl-4 text-xs font-mono">
                                <div>
                                  <span className="font-bold text-slate-500 block text-[10px] uppercase">Exact File Path:</span>
                                  <button
                                    onClick={() => handleCopy(item.filePath, `${item.id}-fullpath`)}
                                    className="text-slate-700 hover:text-amber-600 truncate max-w-full block text-left underline underline-offset-2"
                                  >
                                    {copiedId === `${item.id}-fullpath` ? 'Copied to clipboard!' : item.filePath}
                                  </button>
                                </div>

                                <div>
                                  <span className="font-bold text-slate-500 block text-[10px] uppercase">Category:</span>
                                  <span className="capitalize text-slate-800 font-bold">{item.category}</span>
                                </div>

                                <div>
                                  <span className="font-bold text-slate-500 block text-[10px] uppercase">Access Level:</span>
                                  <span className="text-slate-800">{item.access}</span>
                                </div>

                                {item.testable && (
                                  <div className="pt-1">
                                    <button
                                      onClick={() => handleOpenTester(item)}
                                      className="w-full py-1.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs flex items-center justify-center gap-1.5 shadow-sm"
                                    >
                                      <Play size={11} className="fill-white" />
                                      <span>Run Live Test in Explorer</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* GRID VIEW (Alternative) */}
      {/* ========================================================= */}
      {viewMode === 'grid' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredItems.map((item) => {
            const isCopied = copiedId === item.id;
            const isPage = item.category === 'page';

            return (
              <div
                key={item.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between hover:shadow-md hover:border-slate-300 transition-all duration-200 group"
              >
                <div>
                  {/* Card Top: Badges & Category */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {item.methods.map((method) => (
                        <span
                          key={method}
                          className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-md border ${getMethodBadge(
                            method
                          )}`}
                        >
                          {method}
                        </span>
                      ))}
                      <span className="text-[11px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                        {item.domain}
                      </span>
                    </div>

                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getAccessBadge(
                        item.access
                      )}`}
                    >
                      {item.access}
                    </span>
                  </div>

                  {/* Name & Route Path */}
                  <h3 className="text-base font-bold text-slate-900 mb-1.5 group-hover:text-amber-600 transition-colors">
                    {item.name}
                  </h3>

                  <div className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 mb-3 font-mono text-xs text-slate-700">
                    <span className="truncate" title={item.path}>
                      {item.path}
                    </span>
                    <button
                      onClick={() => handleCopy(item.path, item.id)}
                      className="text-slate-400 hover:text-amber-600 transition-colors shrink-0 p-0.5"
                      title="Copy path"
                    >
                      {isCopied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                    </button>
                  </div>

                  {/* Description */}
                  <p className="text-xs text-slate-600 leading-relaxed mb-3">
                    {item.description}
                  </p>

                  {/* Dynamic Params or Payload notice */}
                  {item.params && item.params.length > 0 && (
                    <div className="mb-2 text-[11px] text-slate-600 bg-amber-50/60 border border-amber-200/50 rounded-md p-1.5 font-mono">
                      <span className="font-bold text-amber-700">Params:</span> {item.params.join(', ')}
                    </div>
                  )}
                  {item.payloadSummary && (
                    <div className="mb-2 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-md p-1.5 font-mono truncate" title={item.payloadSummary}>
                      <span className="font-bold text-slate-700">Body:</span> {item.payloadSummary}
                    </div>
                  )}
                </div>

                {/* Card Footer: Actions & File Location */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs mt-3">
                  <span className="text-[11px] text-slate-400 font-mono truncate max-w-[150px]" title={item.filePath}>
                    {item.filePath.split('/').slice(-2).join('/')}
                  </span>

                  <div className="flex items-center gap-2">
                    {isPage && (
                      <Link
                        href={item.path.includes('[') ? item.path.replace(/\[.*?\]/, 'demo') : item.path}
                        target="_blank"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-50 text-purple-700 hover:bg-purple-100 font-bold transition-colors text-xs border border-purple-200"
                      >
                        <span>Open View</span>
                        <ExternalLink size={12} />
                      </Link>
                    )}

                    {item.testable && (
                      <button
                        onClick={() => handleOpenTester(item)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold transition-colors text-xs border border-emerald-200"
                      >
                        <Play size={11} className="fill-emerald-600" />
                        <span>Ping / Test</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Empty State */}
      {filteredItems.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center max-w-md mx-auto">
          <Terminal size={36} className="mx-auto text-slate-400 mb-3" />
          <h3 className="text-base font-bold text-slate-900 mb-1">No system modules found</h3>
          <p className="text-xs text-slate-500 mb-4">
            No endpoints or views match your active filters or search term.
          </p>
          <button
            onClick={() => {
              setSelectedCategory('all');
              setSelectedDomain('all');
              setSelectedMethod('all');
              setSelectedAccess('all');
              setSearchQuery('');
            }}
            className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-semibold hover:bg-slate-800 transition-colors"
          >
            Clear Filters
          </button>
        </div>
      )}

      {/* Interactive API Tester Modal */}
      {testerOpen && activeTestItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh]">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600">
                  <Terminal size={18} />
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900">{activeTestItem.name}</h3>
                  <span className="font-mono text-xs text-slate-500">{activeTestItem.path}</span>
                </div>
              </div>
              <button
                onClick={() => setTesterOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              {/* Endpoint Description */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-600 flex items-start gap-2">
                <Info size={16} className="text-slate-400 shrink-0 mt-0.5" />
                <span>{activeTestItem.description}</span>
              </div>

              {/* Optional Query Parameters */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                  Query String / Parameters (Optional)
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-slate-400">{activeTestItem.path}?</span>
                  <input
                    type="text"
                    value={testParamInput}
                    onChange={(e) => setTestParamInput(e.target.value)}
                    placeholder={activeTestItem.params ? activeTestItem.params[0] : 'key=value'}
                    className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                  <button
                    onClick={executeApiTest}
                    disabled={testLoading}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
                  >
                    {testLoading ? (
                      <>
                        <RefreshCw size={13} className="animate-spin" />
                        <span>Sending...</span>
                      </>
                    ) : (
                      <>
                        <Play size={13} className="fill-white" />
                        <span>Send Request</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Execution Results */}
              {testStatus !== null && (
                <div className="space-y-2 pt-2">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-700">Response Status:</span>
                      <span
                        className={`font-mono font-bold px-2 py-0.5 rounded ${
                          testStatus >= 200 && testStatus < 300
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {testStatus} {testStatus === 200 ? 'OK' : ''}
                      </span>
                      {testDuration !== null && (
                        <span className="text-slate-400 font-mono text-[11px]">({testDuration}ms)</span>
                      )}
                    </div>

                    <button
                      onClick={() => handleCopy(JSON.stringify(testResponse, null, 2), 'response')}
                      className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1 font-medium"
                    >
                      {copiedId === 'response' ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                      <span>{copiedId === 'response' ? 'Copied' : 'Copy JSON'}</span>
                    </button>
                  </div>

                  {/* JSON response box */}
                  <div className="bg-slate-900 rounded-xl p-4 overflow-x-auto max-h-72 border border-slate-800">
                    <pre className="text-xs font-mono text-emerald-400 whitespace-pre-wrap">
                      {typeof testResponse === 'object'
                        ? JSON.stringify(testResponse, null, 2)
                        : String(testResponse)}
                    </pre>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
              <span className="font-mono">Source: {activeTestItem.filePath}</span>
              <button
                onClick={() => setTesterOpen(false)}
                className="px-3.5 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg font-medium transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
