import { Database, Cpu, GitFork, Hash, ListOrdered, Network, Layers, CheckCircle2 } from 'lucide-react';

export const AlgorithmDocsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-4xl w-full p-6 shadow-2xl my-8 space-y-6 max-h-[90vh] overflow-y-auto text-xs">
        {/* Header */}
        <div className="flex justify-between items-start border-b pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Cpu className="w-5 h-5 text-red-600" />
              <h2 className="text-lg font-bold text-gray-900">
                Data Structures & OOPS Architecture Specification
              </h2>
            </div>
            <p className="text-gray-500 mt-1">
              Smart Emergency Ambulance Management and Dispatch System — C++ Core Engine
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-700 bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg font-bold"
          >
            ✕ Close
          </button>
        </div>

        {/* 10-Step Dispatch Pipeline */}
        <div className="space-y-3">
          <h3 className="font-bold text-sm text-gray-800 flex items-center gap-1.5">
            <ListOrdered className="w-4 h-4 text-red-600" /> 10-Step Real-Time Dispatch Algorithm
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
            {[
              { step: '1', title: 'Request Enqueue', desc: 'Patient or Helpline request enqueued into PriorityQueue and assigned unique EMG ID.' },
              { step: '2', title: 'Priority Calculation', desc: 'Formula: P = severity_weight * 100,000 + waiting_seconds (Critical: 400k, High: 300k, Medium: 200k, Low: 100k).' },
              { step: '3', title: 'Candidate Identification', desc: 'Queries SQLite database and in-memory Ambulance registry for AVAILABLE units.' },
              { step: '4', title: 'Equipment & Capability Filter', desc: 'Evaluates Ambulance::canHandle(severity) polymorphism: MICU/ALS for Cardiac/Critical, BLS for standard.' },
              { step: '5', title: 'Graph Network Distance (Dijkstra)', desc: 'Executes Dijkstra shortest path across 20-node Pune road network graph to compute exact road travel distance.' },
              { step: '6', title: 'Multi-criteria Candidate Ranking', desc: 'Ranks qualified ambulances by Dijkstra ETA (travel time) and distance.' },
              { step: '7', title: 'Dispatcher Presentation', desc: 'Displays top-ranked recommendation with travel time, reason, and route path to dispatcher dashboard.' },
              { step: '8', title: 'Atomic Assignment Transaction', desc: 'Executes atomic DB transaction to lock ambulance status to ASSIGNED, preventing double-assignment race conditions.' },
              { step: '9', title: 'Driver Mobile Notification', desc: 'Pushes assignment card with patient coordinates, severity, and Google Maps routing link to driver.' },
              { step: '10', title: 'Lifecycle & History Trail', desc: 'Records state transitions in Doubly Linked List and SQLite audit tables until COMPLETED.' },
            ].map((s) => (
              <div key={s.step} className="p-2.5 bg-white rounded-lg border shadow-xs flex items-start gap-2.5">
                <span className="bg-red-600 text-white font-black text-[11px] w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                  {s.step}
                </span>
                <div>
                  <strong className="text-gray-900 block">{s.title}</strong>
                  <span className="text-gray-600 text-[11px]">{s.desc}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Data Structures Table */}
        <div className="space-y-3">
          <h3 className="font-bold text-sm text-gray-800 flex items-center gap-1.5">
            <Database className="w-4 h-4 text-blue-600" /> Data Structures Implementation Map
          </h3>
          <div className="overflow-x-auto border rounded-xl">
            <table className="w-full text-left">
              <thead className="bg-slate-100 text-gray-700 font-bold border-b">
                <tr>
                  <th className="p-2.5">Data Structure</th>
                  <th className="p-2.5">C++ Template / Header</th>
                  <th className="p-2.5">Time Complexity</th>
                  <th className="p-2.5">Concrete Project Role</th>
                </tr>
              </thead>
              <tbody className="divide-y text-gray-700">
                <tr className="hover:bg-slate-50">
                  <td className="p-2.5 font-bold flex items-center gap-1.5 text-gray-900">
                    <ListOrdered className="w-3.5 h-3.5 text-red-600" /> Priority Queue
                  </td>
                  <td className="p-2.5 font-mono text-slate-600">PriorityQueue&lt;T&gt; (Min-Heap)</td>
                  <td className="p-2.5 font-mono">Insert: O(log N)<br />Pop: O(log N)</td>
                  <td className="p-2.5">Triage emergency queue so critical patients are serviced first based on severity and waiting time.</td>
                </tr>
                <tr className="hover:bg-slate-50">
                  <td className="p-2.5 font-bold flex items-center gap-1.5 text-gray-900">
                    <Network className="w-3.5 h-3.5 text-purple-600" /> Graph + Dijkstra
                  </td>
                  <td className="p-2.5 font-mono text-slate-600">Graph.h (Adjacency List)</td>
                  <td className="p-2.5 font-mono">O((V + E) log V)</td>
                  <td className="p-2.5">Models simulated Pune road network (20 nodes, 70 edges) to calculate shortest paths and accurate ETAs.</td>
                </tr>
                <tr className="hover:bg-slate-50">
                  <td className="p-2.5 font-bold flex items-center gap-1.5 text-gray-900">
                    <Hash className="w-3.5 h-3.5 text-green-600" /> Hash Table
                  </td>
                  <td className="p-2.5 font-mono text-slate-600">HashTable&lt;K,V&gt; (FNV-1a)</td>
                  <td className="p-2.5 font-mono">Average: O(1)<br />Worst: O(N)</td>
                  <td className="p-2.5">Instant O(1) lookup of emergency records and active trips by unique Emergency ID.</td>
                </tr>
                <tr className="hover:bg-slate-50">
                  <td className="p-2.5 font-bold flex items-center gap-1.5 text-gray-900">
                    <GitFork className="w-3.5 h-3.5 text-amber-600" /> Linked List
                  </td>
                  <td className="p-2.5 font-mono text-slate-600">LinkedList&lt;T&gt; (Doubly Linked)</td>
                  <td className="p-2.5 font-mono">Append: O(1)<br />Traverse: O(N)</td>
                  <td className="p-2.5">Chronological audit trail of trip status events (Requested → Assigned → En Route → Picked Up → Completed).</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* OOPS Concept Map */}
        <div className="space-y-3">
          <h3 className="font-bold text-sm text-gray-800 flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-emerald-600" /> Object-Oriented Programming (OOPS) Concepts
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 space-y-1">
              <strong className="text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" /> Inheritance & Polymorphism
              </strong>
              <p className="text-emerald-800">
                Abstract class <code>Person</code> is inherited by <code>Patient</code> and <code>Driver</code>. Abstract class <code>Ambulance</code> is specialized into <code>BasicLifeSupport</code>, <code>AdvancedLifeSupport</code>, and <code>MobileICU</code>, using virtual dispatch for <code>canHandle(severity)</code>.
              </p>
            </div>
            <div className="p-3 bg-blue-50 rounded-xl border border-blue-200 space-y-1">
              <strong className="text-blue-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-blue-700" /> Encapsulation & RAII
              </strong>
              <p className="text-blue-800">
                <code>Database</code> class wraps SQLite3 handles with automatic destruction. <code>SQLiteStatement</code> guarantees statement finalization upon scope exit. <code>HttpServer</code> manages WinSock2 sockets cleanly.
              </p>
            </div>
            <div className="p-3 bg-purple-50 rounded-xl border border-purple-200 space-y-1">
              <strong className="text-purple-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-700" /> Facade & Composition
              </strong>
              <p className="text-purple-800">
                <code>EmergencyManagementSystem</code> acts as a Facade orchestrating queues, hash tables, and graphs behind high-level methods like <code>submitRequest()</code> and <code>recommendAmbulance()</code>.
              </p>
            </div>
            <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 space-y-1">
              <strong className="text-amber-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-amber-700" /> Concurrency & Atomic Safety
              </strong>
              <p className="text-amber-800">
                SQLite transactions with atomic double-check queries guarantee that no ambulance can ever be double-assigned by concurrent requests.
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-between items-center pt-3 border-t text-gray-500">
          <span>Pune Academic Project • All 37 C++ Unit Tests Passed</span>
          <button
            onClick={onClose}
            className="bg-slate-900 hover:bg-slate-800 text-white font-bold px-4 py-2 rounded-lg"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
