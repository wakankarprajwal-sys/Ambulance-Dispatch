import React, { useEffect, useState } from 'react';
import { api } from './api';
import { PuneMap } from './PuneMap';
import { Truck, Navigation, Phone, CheckCircle, LogOut, RefreshCw } from 'lucide-react';

export const DriverPortal: React.FC<{ token: string; onLogout: () => void; user: any }> = ({
  token,
  onLogout,
  user,
}) => {
  const [assignment, setAssignment] = useState<any | null>(null);
  const [driverLocation, setDriverLocation] = useState<[number, number]>([18.5308, 73.8475]);

  const fetchAssignment = async () => {
    try {
      const res = await api.getDriverAssignment(token);
      if (res.assigned) {
        setAssignment(res);
      } else {
        setAssignment(null);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchAssignment();
    const interval = setInterval(fetchAssignment, 10000);
    return () => clearInterval(interval);
  }, []);

  const handleUpdateStatus = async (newStatus: string) => {
    if (!assignment) return;
    try {
      await api.updateStatus(token, assignment.emergency_id, newStatus, `Driver updated status to ${newStatus}`);
      alert(`Trip status updated to ${newStatus}`);
      fetchAssignment();
    } catch (err) {
      alert('Failed to update status');
    }
  };

  const handleSendGPS = () => {
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(async (pos) => {
        setDriverLocation([pos.coords.latitude, pos.coords.longitude]);
        try {
          await api.updateDriverLocation(token, pos.coords.latitude, pos.coords.longitude);
          alert('GPS location updated to dispatch');
        } catch (err) {
          console.error(err);
        }
      });
    } else {
      alert('Geolocation not supported');
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col max-w-lg mx-auto shadow-xl border-x">
      {/* Driver Header */}
      <header className="bg-slate-900 text-white p-4 flex justify-between items-center">
        <div className="flex items-center gap-2">
          <Truck className="w-5 h-5 text-blue-400" />
          <div>
            <h1 className="font-bold text-sm leading-tight">Driver Unit: {user?.fullName || 'Driver'}</h1>
            <span className="text-[10px] text-slate-400">Ambulance Active Duty</span>
          </div>
        </div>
        <button
          onClick={onLogout}
          className="text-slate-400 hover:text-white p-1 rounded text-xs flex items-center gap-1"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </header>

      {/* Main Content */}
      <div className="flex-1 p-4 space-y-4">
        {/* GPS Broadcast Bar */}
        <div className="bg-white p-3 rounded-lg border shadow-sm flex justify-between items-center text-xs">
          <div>
            <span className="text-gray-500 block text-[10px] uppercase">My Vehicle Location</span>
            <span className="font-semibold text-gray-800">
              {driverLocation[0].toFixed(4)}, {driverLocation[1].toFixed(4)}
            </span>
          </div>
          <button
            onClick={handleSendGPS}
            className="bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 px-3 py-1.5 rounded flex items-center gap-1 font-semibold"
          >
            <Navigation className="w-3.5 h-3.5" /> Broadcast GPS
          </button>
        </div>

        {/* Assignment Card */}
        {assignment ? (
          <div className="bg-white rounded-xl border-2 border-blue-500 p-4 shadow-sm space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <div>
                <span className="text-[10px] font-bold text-blue-600 uppercase">Active Assignment</span>
                <h2 className="text-base font-bold text-gray-900">{assignment.emergency_id}</h2>
              </div>
              <span className="bg-blue-100 text-blue-800 font-bold px-2 py-0.5 rounded text-xs">
                {assignment.status}
              </span>
            </div>

            {/* Emergency Info */}
            <div className="space-y-2 text-xs">
              <div className="bg-gray-50 p-2.5 rounded">
                <span className="text-gray-400 text-[10px] uppercase block">Emergency Details</span>
                <span className="font-bold text-gray-800 text-sm block">
                  {assignment.emergency_type} ({assignment.severity})
                </span>
                <span className="text-gray-600 block mt-0.5">
                  Patient: {assignment.patient_name || 'Anonymous'}
                </span>
                {assignment.contact_number && (
                  <span className="text-blue-600 font-medium flex items-center gap-1 mt-1">
                    <Phone className="w-3 h-3" /> {assignment.contact_number}
                  </span>
                )}
              </div>

              <div className="bg-gray-50 p-2.5 rounded">
                <span className="text-gray-400 text-[10px] uppercase block">Patient Location</span>
                <span className="font-semibold text-gray-800 block">
                  {assignment.address || 'Pune Area'}
                </span>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${assignment.latitude},${assignment.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-600 hover:underline flex items-center gap-1 mt-1 font-medium"
                >
                  <Navigation className="w-3 h-3" /> Open in Google Maps
                </a>
              </div>

              {assignment.hospital_name && (
                <div className="bg-gray-50 p-2.5 rounded">
                  <span className="text-gray-400 text-[10px] uppercase block">Destination Hospital</span>
                  <span className="font-bold text-gray-800">{assignment.hospital_name}</span>
                  <span className="text-gray-500 block text-[11px]">{assignment.hospital_phone}</span>
                </div>
              )}
            </div>

            {/* Map Preview */}
            <div className="h-44 rounded overflow-hidden">
              <PuneMap
                center={[assignment.latitude, assignment.longitude]}
                selectedLocation={[assignment.latitude, assignment.longitude]}
                height="100%"
                zoom={13}
              />
            </div>

            {/* Status Update Actions */}
            <div className="space-y-2 pt-2 border-t">
              <span className="text-[10px] font-bold text-gray-500 uppercase block">Update Trip Progress</span>
              <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
                <button
                  onClick={() => handleUpdateStatus('EN_ROUTE')}
                  className="p-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-center"
                >
                  Ambulance En Route
                </button>
                <button
                  onClick={() => handleUpdateStatus('PATIENT_PICKED_UP')}
                  className="p-2 bg-amber-600 hover:bg-amber-700 text-white rounded text-center"
                >
                  Patient Picked Up
                </button>
                <button
                  onClick={() => handleUpdateStatus('HOSPITAL_REACHED')}
                  className="p-2 bg-purple-600 hover:bg-purple-700 text-white rounded text-center"
                >
                  Hospital Reached
                </button>
                <button
                  onClick={() => handleUpdateStatus('COMPLETED')}
                  className="p-2 bg-green-600 hover:bg-green-700 text-white rounded text-center flex items-center justify-center gap-1"
                >
                  <CheckCircle className="w-3.5 h-3.5" /> Trip Completed
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-xl p-8 border text-center space-y-3">
            <CheckCircle className="w-10 h-10 text-green-500 mx-auto" />
            <h3 className="font-bold text-gray-800 text-sm">No Active Assignment</h3>
            <p className="text-xs text-gray-500">
              You are currently on standby. The dispatcher will assign emergency trips to your unit based on proximity and priority.
            </p>
            <button
              onClick={fetchAssignment}
              className="mt-2 text-xs text-blue-600 hover:underline flex items-center gap-1 mx-auto"
            >
              <RefreshCw className="w-3 h-3" /> Check for updates
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
