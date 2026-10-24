import { Database, Cpu, GitFork, Hash, ListOrdered, Network, Layers, CheckCircle2 } from 'lucide-react';

export const AlgorithmDocsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50 overflow-y-auto">
      <div className="ops-panel max-w-4xl w-full p-6 my-8 space-y-6 max-h-[90vh] overflow-y-auto text-xs text-resq-200">
        <div className="flex justify-between items-start border-b border-resq-750 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Cpu className="w-5 h-5 text-ops-cyan" />
              <h2 className="text-lg font-display font-semibold tracking-wide uppercase text-white">
                Data Structures & OOPS Architecture Specification
              </h2>
            </div>
            <p className="text-resq-400 mt-1">
              Smart Emergency Ambulance Management and Dispatch System — C++ Core Engine
            </p>
          </div>
          <button
            onClick={onClose}
            className="ops-btn"
          >
            Close
          </button>
        </div>

        <div className="space-y-3">
          <h3 className="font-semibold text-sm text-white flex items-center gap-1.5">
            <ListOrdered className="w-4 h-4 text-ops-red" /> 10-Step Real-Time Dispatch Algorithm
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 bg-resq-950 p-3 border border-resq-750">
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
              <div key={s.step} className="p-2.5 bg-resq-900 border border-resq-750 flex items-start gap-2.5">
                <span className="bg-ops-red text-white font-mono text-[11px] w-5 h-5 flex items-center justify-center flex-shrink-0 mt-0.5">
                  {s.step}
                </span>
                <div>
                  <strong className="text-white block">{s.title}</strong>
                  <span className="text-resq-400 text-[11px]">{s.desc}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="font-semibold text-sm text-white flex items-center gap-1.5">
            <Database className="w-4 h-4 text-ops-cyan" /> Data Structures Implementation Map
          </h3>
          <div className="overflow-x-auto border border-resq-750">
            <table className="w-full text-left">
              <thead className="bg-resq-950 text-resq-300 font-semibold border-b border-resq-750">
                <tr>
                  <th className="p-2.5">Data Structure</th>
                  <th className="p-2.5">C++ Template / Header</th>
                  <th className="p-2.5">Time Complexity</th>
                  <th className="p-2.5">Concrete Project Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-resq-750 text-resq-300">
                <tr className="hover:bg-resq-850">
                  <td className="p-2.5 font-semibold flex items-center gap-1.5 text-white">
                    <ListOrdered className="w-3.5 h-3.5 text-ops-red" /> Priority Queue
                  </td>
                  <td className="p-2.5 font-mono text-ops-cyan">PriorityQueue&lt;T&gt; (Min-Heap)</td>
                  <td className="p-2.5 font-mono text-resq-400">Insert: O(log N)<br />Pop: O(log N)</td>
                  <td className="p-2.5 text-resq-400">Triage emergency queue so critical patients are serviced first based on severity and waiting time.</td>
                </tr>
                <tr className="hover:bg-resq-850">
                  <td className="p-2.5 font-semibold flex items-center gap-1.5 text-white">
                    <Network className="w-3.5 h-3.5 text-ops-blue" /> Graph + Dijkstra
                  </td>
                  <td className="p-2.5 font-mono text-ops-cyan">Graph.h (Adjacency List)</td>
                  <td className="p-2.5 font-mono text-resq-400">O((V + E) log V)</td>
                  <td className="p-2.5 text-resq-400">Models simulated Pune road network (20 nodes, 70 edges) to calculate shortest paths and accurate ETAs.</td>
                </tr>
                <tr className="hover:bg-resq-850">
                  <td className="p-2.5 font-semibold flex items-center gap-1.5 text-white">
                    <Hash className="w-3.5 h-3.5 text-ops-teal" /> Hash Table
                  </td>
                  <td className="p-2.5 font-mono text-ops-cyan">HashTable&lt;K,V&gt; (FNV-1a)</td>
                  <td className="p-2.5 font-mono text-resq-400">Average: O(1)<br />Worst: O(N)</td>
                  <td className="p-2.5 text-resq-400">Instant O(1) lookup of emergency records and active trips by unique Emergency ID.</td>
                </tr>
                <tr className="hover:bg-resq-850">
                  <td className="p-2.5 font-semibold flex items-center gap-1.5 text-white">
                    <GitFork className="w-3.5 h-3.5 text-ops-amber" /> Linked List
                  </td>
                  <td className="p-2.5 font-mono text-ops-cyan">LinkedList&lt;T&gt; (Doubly Linked)</td>
                  <td className="p-2.5 font-mono text-resq-400">Append: O(1)<br /> Traverse: O(N)</td>
                  <td className="p-2.5 text-resq-400">Chronological audit trail of trip status events (Requested → Assigned → En Route → Picked Up → Completed).</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="font-semibold text-sm text-white flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-ops-teal" /> Object-Oriented Programming (OOPS) Concepts
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3 bg-resq-950 border border-ops-teal-border space-y-1">
              <strong className="text-ops-teal-bright flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> Inheritance & Polymorphism
              </strong>
              <p className="text-resq-400">
                Abstract class <code>Person</code> is inherited by <code>Patient</code> and <code>Driver</code>. Abstract class <code>Ambulance</code> is specialized into <code>BasicLifeSupport</code>, <code>AdvancedLifeSupport</code>, and <code>MobileICU</code>, using virtual dispatch for <code>canHandle(severity)</code>.
              </p>
            </div>
            <div className="p-3 bg-resq-950 border border-ops-blue-border space-y-1">
              <strong className="text-blue-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-ops-blue" /> Encapsulation & RAII
              </strong>
              <p className="text-resq-400">
                <code>Database</code> class wraps SQLite3 handles with automatic destruction. <code>SQLiteStatement</code> guarantees statement finalization upon scope exit. <code>HttpServer</code> manages WinSock2 sockets cleanly.
              </p>
            </div>
            <div className="p-3 bg-resq-950 border border-ops-cyan-border space-y-1">
              <strong className="text-ops-cyan flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> Facade & Composition
              </strong>
              <p className="text-resq-400">
                <code>EmergencyManagementSystem</code> acts as a Facade orchestrating queues, hash tables, and graphs behind high-level methods like <code>submitRequest()</code> and <code>recommendAmbulance()</code>.
              </p>
            </div>
            <div className="p-3 bg-resq-950 border border-ops-amber-border space-y-1">
              <strong className="text-amber-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-ops-amber" /> Concurrency & Atomic Safety
              </strong>
              <p className="text-resq-400">
                SQLite transactions with atomic double-check queries guarantee that no ambulance can ever be double-assigned by concurrent requests.
              </p>
            </div>
          </div>
        </div>

        <div className="flex justify-between items-center pt-3 border-t border-resq-750 text-resq-400">
          <span>Pune Academic Project • All 39 C++ Unit Tests Passed</span>
          <button
            onClick={onClose}
            className="ops-btn ops-btn-primary"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
