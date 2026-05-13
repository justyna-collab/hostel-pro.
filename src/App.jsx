import React, { useState, useEffect } from 'react';

const API = '/api';

const App = () => {
  const [data, setData] = useState({ locations: [], rentals: [], archive: [], maintenance: [], apartments: [] });
  const [lastState, setLastState] = useState(null);
  const [activeTab, setActiveTab] = useState('current'); // current, apartments, calendar, archive, maint
  const [showAddForm, setShowAddForm] = useState(false);
  const [showIssueForm, setShowIssueForm] = useState(false);
  const [newIssue, setNewIssue] = useState({ title: '', roomNumber: '', description: '', priority: 'low' });
  const [newGuest, setNewGuest] = useState({
    name: '', locationId: 'l1', roomNumber: '1', price: '', deadline: '',
    depositAmount: '', depositStatus: 'received', notes: '', phone: '', moveInDate: '', peopleCount: '1'
  });
  const [showEditForm, setShowEditForm] = useState(false);
  const [editingGuest, setEditingGuest] = useState(null);
  const [showRoomEditForm, setShowRoomEditForm] = useState(false);
  const [editingRoom, setEditingRoom] = useState(null);
  const [expandedRoom, setExpandedRoom] = useState(null);
  const [selectedLocationId, setSelectedLocationId] = useState('l1');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear().toString());
  const [showAptEditForm, setShowAptEditForm] = useState(false);
  const [editingApt, setEditingApt] = useState(null);
  const [showIssueEditForm, setShowIssueEditForm] = useState(false);
  const [editingIssue, setEditingIssue] = useState(null);
  const [showAddRoomForm, setShowAddRoomForm] = useState(false);
  const [newRoom, setNewRoom] = useState({ number: '', totalBeds: 1, status: 'clean', features: '' });
  const [showAddAptForm, setShowAddAptForm] = useState(false);
  const [newApt, setNewApt] = useState({ address: '', basePrice: '', contractUntil: '' });
  const [showMoveForm, setShowMoveForm] = useState(false);
  const [movingGuest, setMovingGuest] = useState(null);

  useEffect(() => { 
    fetchData(); // Initial load
    
    // Polling every 5 seconds to keep all colleagues in sync
    const interval = setInterval(() => {
      // Only fetch if no modal is open (to avoid interrupting user input)
      if (!showAddForm && !showEditForm && !showIssueForm && !showAptEditForm && !showIssueEditForm && !showAddRoomForm && !showAddAptForm) {
        fetchData();
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [showAddForm, showEditForm, showIssueForm, showAptEditForm, showIssueEditForm, showAddRoomForm, showAddAptForm]);

  const fetchData = async () => {
    try {
      const res = await fetch(`${API}/data`);
      const json = await res.json();
      setData({
        locations: json.locations || [],
        rentals: json.rentals || [],
        archive: json.archive || [],
        maintenance: json.maintenance || [],
        apartments: json.apartments || []
      });
    } catch (e) { console.error("Fetch error", e); }
  };

  const apiPut = async (url, body) => {
    setLastState(JSON.parse(JSON.stringify(data))); // Deep clone for undo
    await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    fetchData();
  };

  const handleUndo = async () => {
    if (!lastState) return;
    if (!window.confirm("Czy na pewno cofnąć ostatnią zmianę?")) return;
    try {
      await fetch(`${API}/data`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(lastState)
      });
      setLastState(null);
      fetchData();
    } catch (e) { console.error("Undo error", e); }
  };

  const handleAddGuest = async (e) => {
    e.preventDefault();
    const guestData = {
      ...newGuest,
      paid: false,
      moveInDate: newGuest.moveInDate || new Date().toISOString().split('T')[0],
      paymentHistory: []
    };
    try {
      setLastState(JSON.parse(JSON.stringify(data)));
      await fetch(`${API}/rentals`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(guestData)
      });
      setShowAddForm(false);
      setNewGuest({ name: '', locationId: 'l1', roomNumber: '1', price: '', deadline: '', depositAmount: '', depositStatus: 'received', notes: '', phone: '', moveInDate: '', peopleCount: '1' });
      fetchData();
    } catch (e) { console.error(e); }
  };

  const handleTogglePaid = async (rental, e) => {
    e?.stopPropagation();
    // Feature 5 optimization: If marking as paid, and it was overdue, maybe advance payment?
    // For now, keep it simple toggle but with visual confirmation
    await apiPut(`${API}/rentals/${rental.id}`, { paid: !rental.paid });
  };

  // Zamknij bieżący okres → zapisz do historii → przejdź na następny
  const handleAdvancePayment = async (rental) => {
    const now = new Date();
    const months = ['Styczeń','Luty','Marzec','Kwiecień','Maj','Czerwiec','Lipiec','Sierpień','Wrzesień','Październik','Listopad','Grudzień'];
    const entry = { month: months[now.getMonth()], note: `${rental.price} zł — opłacone ${now.toLocaleDateString('pl-PL')}` };
    const history = [...(rental.paymentHistory || []), entry];

    const update = {
      paid: false,
      paymentHistory: history,
    };

    // Przesuń następną płatność jako bieżącą (jeśli ustawiona)
    if (rental.nextPaymentDate) {
      update.price = rental.nextPaymentAmount || rental.price;
      update.deadline = rental.nextPaymentDate;
      update.nextPaymentDate = '';
      update.nextPaymentAmount = '';
    } else {
      // Jeśli nie ustawiono ręcznie, wylicz automatycznie na podstawie POPRZEDNIEGO terminu (cykl)
      // To rozwiązuje problem spóźnionych płatności (jak u Świtały)
      const nextDeadline = calculateNextCycleDate(rental.deadline);
      update.deadline = nextDeadline;
    }

    await apiPut(`${API}/rentals/${rental.id}`, update);
  };

  // Przedłuż pobyt — utwórz następny okres płatności
  const handleExtend = async (rental) => {
    const nextAmount = window.prompt('Kwota za następny okres (PLN):', rental.price);
    if (nextAmount === null) return;
    
    // Sugeruj datę: 1 miesiąc później minus 1 dzień od obecnego terminu
    const suggestedDate = calculateNextCycleDate(rental.deadline);
    const nextDate = window.prompt('Termin następnej płatności (RRRR-MM-DD):', suggestedDate);
    if (!nextDate) return;

    await apiPut(`${API}/rentals/${rental.id}`, {
      nextPaymentAmount: nextAmount,
      nextPaymentDate: nextDate,
      deadline: nextDate // Synchronizuj natychmiast termin z następną płatnością (prośba użytkownika)
    });
  };

  const handleCheckout = async (id) => {
    if (!window.confirm("Czy na pewno wymeldować tego lokatora?")) return;
    try {
      setLastState(JSON.parse(JSON.stringify(data)));
      await fetch(`${API}/checkout/${id}`, { method: 'POST' });
      fetchData();
    } catch (e) { console.error(e); }
  };

  const handleUpdateGuest = async (e) => {
    e.preventDefault();
    await apiPut(`${API}/rentals/${editingGuest.id}`, editingGuest);
    setShowEditForm(false);
  };

  const handleMoveGuest = async (e) => {
    e.preventDefault();
    if (!movingGuest.roomNumber) {
      alert("Wybierz pokój docelowy");
      return;
    }
    
    // Safety check: is the room already full?
    const room = locations.find(l => l.id === movingGuest.locationId)?.rooms.find(r => r.number === movingGuest.roomNumber);
    const roomRentals = data.rentals.filter(r => r.roomNumber === movingGuest.roomNumber && r.locationId === movingGuest.locationId && r.id !== movingGuest.id);
    const currentOcc = roomRentals.reduce((s, r) => s + (parseInt(r.peopleCount) || 1), 0);
    const capacity = room?.totalBeds || 0;
    const guestCount = parseInt(movingGuest.peopleCount) || 1;

    if (currentOcc + guestCount > capacity) {
      if (!window.confirm(`Uwaga: W pokoju ${movingGuest.roomNumber} nie ma wystarczającej liczby wolnych łóżek (${currentOcc + guestCount}/${capacity}). Kontynuować mimo to?`)) {
        return;
      }
    }

    await apiPut(`${API}/rentals/${movingGuest.id}`, { 
      locationId: movingGuest.locationId, 
      roomNumber: movingGuest.roomNumber 
    });
    setShowMoveForm(false);
    setMovingGuest(null);
  };

  const handleCycleRoomStatus = async (room, e) => {
    e.stopPropagation();
    const statuses = ['clean', 'dirty', 'cleaning'];
    const next = statuses[(statuses.indexOf(room.status || 'clean') + 1) % 3];
    await apiPut(`${API}/rooms/${room.number}`, { status: next, locationId: selectedLocationId });
  };

  const handleUpdateRoomFeatures = (room, e) => {
    e.stopPropagation();
    setEditingRoom({ ...room, locationId: selectedLocationId });
    setShowRoomEditForm(true);
  };

  const handleSaveRoomDetails = async (e) => {
    e.preventDefault();
    await apiPut(`${API}/rooms/${editingRoom.number}`, editingRoom);
    setShowRoomEditForm(false);
  };

  // Maintenance Handlers
  const handleAddIssue = async (e) => {
    e.preventDefault();
    try {
      await fetch(`${API}/maintenance`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newIssue)
      });
      setShowIssueForm(false);
      setNewIssue({ title: '', roomNumber: '', description: '', priority: 'low' });
      fetchData();
    } catch (e) { console.error(e); }
  };

  const handleUpdateIssue = async (id, update) => {
    await apiPut(`${API}/maintenance/${id}`, update);
  };

  const handleDeleteIssue = async (id) => {
    if (!window.confirm("Usunąć zgłoszenie?")) return;
    await fetch(`${API}/maintenance/${id}`, { method: 'DELETE' });
    fetchData();
  };

  const handleEditIssueSave = async (e) => {
    e.preventDefault();
    await apiPut(`${API}/maintenance/${editingIssue.id}`, editingIssue);
    setShowIssueEditForm(false);
  };

  const handleAddRoom = async (e) => {
    e.preventDefault();
    await fetch(`${API}/rooms`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...newRoom, locationId: selectedLocationId })
    });
    setShowAddRoomForm(false);
    setNewRoom({ number: '', totalBeds: 1, status: 'clean', features: '' });
    fetchData();
  };

  const handleAddApt = async (e) => {
    e.preventDefault();
    await fetch(`${API}/apartments`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newApt)
    });
    setShowAddAptForm(false);
    setNewApt({ address: '', basePrice: '', contractUntil: '' });
    fetchData();
  };

  const isOverdue = (d, paid) => !paid && d && new Date(d) < new Date();
  const getStatusEmoji = (s) => ({ clean:'✨', dirty:'🧹', cleaning:'🫧', other: '🛠️' }[s] || '✨');
  const getStatusLabel = (room) => {
    if (room.status === 'other') return room.customStatus || 'Inne';
    return { clean:'Czysty', dirty:'Do sprzątania', cleaning:'Sprzątanie' }[room.status] || 'Czysty';
  };

  const getBedLabel = (count) => {
    if (count === 1) return 'łóżko';
    if (count >= 2 && count <= 4) return 'łóżka';
    return 'łóżek';
  };

  const calculateNextCycleDate = (dateStr) => {
    if (!dateStr) return '';
    const [year, month, day] = dateStr.split('-').map(Number);
    const isLastDay = new Date(year, month, 0).getDate() === day;
    
    let nextMonth = month;
    let nextYear = year;
    if (nextMonth > 11) {
       nextMonth = 0;
       nextYear++;
    }
    
    const nextMonthLastDay = new Date(nextYear, nextMonth + 1, 0).getDate();
    const nextDay = isLastDay ? nextMonthLastDay : Math.min(day, nextMonthLastDay);
    
    const nextDate = new Date(nextYear, nextMonth, nextDay);
    const yyyy = nextDate.getFullYear();
    const mm = String(nextDate.getMonth() + 1).padStart(2, '0');
    const dd = String(nextDate.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const fmtDate = (d) => {
    if (!d) return '—';
    try { return new Date(d).toLocaleDateString('pl-PL', { day:'2-digit', month:'2-digit', year:'numeric' }); } catch { return d; }
  };

  const daysUntil = (d) => {
    if (!d) return null;
    const diff = new Date(d).setHours(0,0,0,0) - new Date().setHours(0,0,0,0);
    return Math.ceil(diff / 86400000);
  };

  // ═══ CALCULATIONS ═══
  const locations = data.locations || [];
  const currentLoc = locations.find(l => l.id === selectedLocationId) || locations[0] || { rooms: [], name: '' };
  const allRooms = locations.flatMap(l => l.rooms || []);
  const currentRooms = currentLoc?.rooms || [];
  
  // Totals for the current location
  const locationRentals = data.rentals.filter(r => r.locationId === selectedLocationId);
  const totalIncome = locationRentals.reduce((s, r) => s + (parseFloat(r.price) || 0), 0);
  const paidIncome = locationRentals.filter(r => r.paid).reduce((s, r) => s + (parseFloat(r.price) || 0), 0);
  const unpaidIncome = totalIncome - paidIncome;
  const totalBeds = currentRooms.reduce((s, r) => s + (r.totalBeds || 0), 0);
  const occBeds = locationRentals.reduce((s, r) => s + (parseInt(r.peopleCount) || 1), 0);
  const freeBeds = currentRooms.reduce((sum, rm) => {
    const occ = locationRentals.filter(r => r.roomNumber === rm.number).reduce((s, r) => s + (parseInt(r.peopleCount) || 1), 0);
    return sum + Math.max(0, (rm.totalBeds || 0) - occ);
  }, 0);

  // ═══ ROOM CARDS ═══
  const renderRoomCards = (room) => {
    const roomRentals = data.rentals.filter(r => r.roomNumber === room.number && r.locationId === selectedLocationId);
    const isOccupied = roomRentals.length > 0;
    const occ = roomRentals.reduce((s, r) => s + (parseInt(r.peopleCount) || 1), 0);
    const cap = room.totalBeds || 0;
    const isFull = occ >= cap && cap > 0;
    const isExp = expandedRoom === room.number;

    return (
      <div key={room.number}
        className={`room-card ${isOccupied ? 'occupied' : 'vacant'} ${isFull ? 'full' : ''} ${isExp ? 'expanded' : ''}`}
        onClick={() => setExpandedRoom(isExp ? null : room.number)}
      >
        {/* Header */}
        <div className="rc-header">
          <div className="rc-num-wrap">
            <span className="rc-num">{room.number}</span>
            <div className="bed-status-icons">
              {Array.from({ length: cap }).map((_, i) => (
                <span key={i} className={`bed-icon ${i < occ ? 'occupied' : 'vacant'}`} title={i < occ ? 'Zajęte' : 'Wolne'}>
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>
                </span>
              ))}
            </div>
          </div>
          <div className="rc-meta">
            <span className="room-features-badge" 
              onClick={(e) => handleUpdateRoomFeatures(room, e)}
              title="Kliknij, aby edytować wyposażenie">
              ✦ {room.features ? 'Wyposażenie' : 'Brak info'}
            </span>
            {isOccupied ? (
              <span className={`occ-badge ${isFull ? 'is-full' : ''}`}>{occ}/{cap} <small>os.</small></span>
            ) : (
              <span className={`status-chip ${room.status || 'clean'}`}
                onClick={(e) => handleCycleRoomStatus(room, e)}>
                {getStatusEmoji(room.status)} {getStatusLabel(room)}
              </span>
            )}
          </div>
        </div>
        
        {isExp && (
          <div className="rc-features-row" onClick={(e) => handleUpdateRoomFeatures(room, e)}>
            ✨ {room.features || ''} 
            {(!room.features || !room.features.toLowerCase().includes('lodów')) && (
              <span className="shared-info"> (lodówka wspólna w salonie)</span>
            )}
            <span className="edit-hint">✎ edytuj</span>
          </div>
        )}

        {/* Body */}
        {isOccupied ? (
          <div className="rc-body">
            {roomRentals.map(r => {
              const overdue = isOverdue(r.deadline, r.paid);
              const days = daysUntil(r.deadline);
              const hasNext = r.nextPaymentDate && r.nextPaymentAmount;

              return (
                <div key={r.id} className={`tenant ${overdue ? 'overdue' : ''}`}>
                  <div className="t-top">
                    <div className="t-name-col">
                      <span className="t-name">{r.name}</span>
                      {r.phone && <span className="t-phone">📞 {r.phone}</span>}
                    </div>
                    <button className={`pay-pill ${r.paid ? 'paid' : overdue ? 'overdue' : 'due'}`}
                      onClick={(e) => handleTogglePaid(r, e)}>
                      {r.paid ? '✓ Opłacone' : overdue ? '✕ Zaległe' : '○ Do zapłaty'}
                    </button>
                  </div>

                  <div className="t-grid">
                    <div className="t-field">
                      <span className="t-label">Kwota</span>
                      <span className="t-val price">{r.price} zł</span>
                    </div>
                    <div className="t-field">
                      <span className="t-label">Termin</span>
                      <span className={`t-val ${overdue ? 'overdue-val' : days !== null && days <= 3 && days >= 0 ? 'soon-val' : ''}`}>
                        {fmtDate(r.deadline)}
                        {overdue && <span className="flag flag-overdue">zaległy!</span>}
                        {!overdue && days !== null && days <= 3 && days >= 0 && <span className="flag flag-soon">{days}d</span>}
                      </span>
                    </div>
                    <div className={`t-field ${hasNext ? 'highlight-next' : ''}`}>
                      <span className="t-label">Następna płatność</span>
                      <span className="t-val next">
                        {hasNext ? <>{fmtDate(r.nextPaymentDate)} — <strong>{r.nextPaymentAmount} zł</strong></> : (
                          <span className="no-next">nie ustawiono</span>
                        )}
                      </span>
                    </div>
                    <div className="t-field">
                      <span className="t-label">Kaucja</span>
                      <span className="t-val">{r.depositAmount > 0 ? `${r.depositAmount} zł` : 'brak'}</span>
                    </div>
                  </div>

                  {r.notes && <div className="t-notes">{r.notes}</div>}

                  {isExp && (
                    <div className="t-expanded" onClick={e => e.stopPropagation()}>
                      {r.paymentHistory?.length > 0 && (
                        <div className="t-history">
                          <div className="t-history-title">📋 Historia płatności</div>
                          {r.paymentHistory.map((h, i) => (
                            <div key={i} className="t-hist-row">
                              <span className="t-hist-month">{h.month}</span>
                              <span className="t-hist-note">{h.note}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="t-period-actions">
                        {/* Improved Quick Pay: Szybka wpłata button */}
                        {!r.paid && overdue && (
                          <button className="quick-pay-btn" onClick={() => handleTogglePaid(r)}>
                            ⚡ Potwierdź wpłatę (Szybka akcja)
                          </button>
                        )}
                        {r.paid && (
                          <button 
                            className="adv-btn" 
                            onClick={hasNext ? () => handleAdvancePayment(r) : null}
                            disabled={!hasNext}
                            style={{ opacity: hasNext ? 1 : 0.4, cursor: hasNext ? 'pointer' : 'not-allowed' }}
                          >
                            ✓ {hasNext ? "Zamknij okres → przejdź do następnej" : "Zamknij okres (najpierw ustaw kolejny)"}
                          </button>
                        )}
                        <button className="ext-btn" onClick={() => handleExtend(r)}>
                          📅 {hasNext ? 'Zmień następną płatność' : 'Ustaw następną płatność'}
                        </button>
                      </div>

                      <div className="t-actions">
                        <button className="act-btn move" onClick={() => { setMovingGuest({...r}); setShowMoveForm(true); }}>✈️ Przenieś</button>
                        <button className="act-btn edit" onClick={() => { setEditingGuest({...r}); setShowEditForm(true); }}>✏️ Edytuj</button>
                        <button className="act-btn out" onClick={() => handleCheckout(r.id)}>🚪 Wymelduj</button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {!isFull && isExp && (
              <button className="add-room-btn" onClick={(e) => { e.stopPropagation(); setNewGuest({...newGuest, roomNumber: room.number, locationId: selectedLocationId}); setShowAddForm(true); }}>
                + Domelduj osobę
              </button>
            )}
          </div>
        ) : (
          <div className="rc-body vacant-body">
            <div className="vac-icon">🔑</div>
            <div className="vac-text">Pokój wolny</div>
            <div className="vac-beds">{cap} {getBedLabel(cap)}</div>
            <button className="add-room-btn" onClick={(e) => { e.stopPropagation(); setNewGuest({...newGuest, roomNumber: room.number, locationId: selectedLocationId}); setShowAddForm(true); }}>
              + Zamelduj
            </button>
          </div>
        )}

        {isOccupied && !isExp && <div className="rc-hint">▾ kliknij po szczegóły</div>}
      </div>
    );
  };

  // ═══ CALENDAR (GRAFIK) ═══
  const renderCalendar = () => {
    // Generate next 21 days
    const days = Array.from({ length: 21 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() + i);
      return d;
    });

    const isDateInRange = (start, end, target) => {
      const s = new Date(start).setHours(0,0,0,0);
      const e = new Date(end).setHours(0,0,0,0);
      const t = new Date(target).setHours(0,0,0,0);
      return t >= s && t <= e;
    };

    return (
      <div className="cal-wrap">
        <h2 className="sec-title">📅 Grafik Obłożenia (Najbliższe 3 tygodnie)</h2>
        <div className="cal-container">
          <table className="cal-table">
            <thead>
              <tr>
                <th className="sticky-col">Pokój</th>
                {days.map((d, i) => (
                  <th key={i} className={d.getDay() === 0 || d.getDay() === 6 ? 'weekend' : ''}>
                    <div className="cal-day-num">{d.getDate()}</div>
                    <div className="cal-day-name">{["nd","pn","wt","śr","cz","pt","so"][d.getDay()]}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {currentRooms.map(room => (
                <tr key={room.number}>
                  <td className="sticky-col"><b>Pokój {room.number}</b></td>
                  {days.map((d, i) => {
                    const rentals = data.rentals.filter(r => r.roomNumber === room.number && r.locationId === selectedLocationId);
                    // Simple logic: if tenant's deadline is > today, they are there
                    const activeRental = rentals.find(r => {
                      const moveIn = new Date(r.moveInDate || '2000-01-01');
                      const deadline = new Date(r.deadline);
                      return d >= moveIn && d <= deadline;
                    });

                    return (
                      <td key={i} className={`cal-cell ${activeRental ? 'occ' : ''}`}>
                        {activeRental && (
                          <div className={`cal-segment ${activeRental.paid ? 'paid' : (isOverdue(activeRental.deadline, activeRental.paid) ? 'unpaid' : 'pending')}`} title={`${activeRental.name}: do ${fmtDate(activeRental.deadline)}`}>
                            {activeRental.name.split(' ')[0]}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="apt-hint">Wskazówka: Kolory pokazują opłacone (zielony), nadchodzące (żółty) i zaległe (czerwony) pobyty.</div>
      </div>
    );
  };

  // ═══ ARCHIVE ═══
  const renderArchive = () => {
    const filtered = data.archive.filter(r => r.name.toLowerCase().includes(searchTerm.toLowerCase()));
    
    const sections = [
      { id: 'hostel', label: '🏨 Hostel (Wyszyńskiego 12)', filter: r => !r.type || r.type === 'hostel' },
      { id: 'apartment_room', label: '🏙️ Mieszkanie - Pokoje (Wyszyńskiego 12/0)', filter: r => r.type === 'apartment_room' },
      { id: 'apartment_full', label: '🏠 Mieszkania Całościowe', filter: r => r.type === 'apartment_full' }
    ];

    return (
      <div className="archive-wrap">
        <div className="archive-header">
          <h2 className="sec-title">📁 Archiwum lokatorów</h2>
          <input 
            type="text" 
            placeholder="Szukaj lokatora (imię, nazwisko)..." 
            className="search-inp" 
            value={searchTerm} 
            onChange={e => setSearchTerm(e.target.value)} 
          />
        </div>
        
        {sections.map(sec => {
          const items = filtered.filter(sec.filter);
          if (items.length === 0) return null;
          return (
            <div key={sec.id} className="archive-section">
              <h3 className="arch-sec-title">{sec.label}</h3>
              <div className="arch-list">
                {items.map(r => (
                  <div key={r.id} className="arch-item">
                    <div className="arch-top">
                      <span className="arch-name">{r.name}</span>
                      <span className="arch-room">{r.roomNumber.startsWith('ul.') ? r.roomNumber : `Pokój ${r.roomNumber}`}</span>
                    </div>
                    <div className="arch-meta">
                      <span>💰 {r.price} zł</span>
                      <span>📅 Wymeldowano: {fmtDate(r.checkoutDate)}</span>
                    </div>
                    {r.notes && <div className="arch-notes">{r.notes}</div>}
                    {r.paymentHistory?.length > 0 && (
                      <details className="arch-hist-details">
                        <summary>Wyświetl historię płatności ({r.paymentHistory.length})</summary>
                        <div className="arch-hist-content">
                          {r.paymentHistory.map((h, i) => (
                            <div key={i} className="arch-hist-row">{h.month}: {h.note}</div>
                          ))}
                        </div>
                      </details>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  // ═══ APARTMENTS ═══
  const handleSaveApt = async (e) => {
    e.preventDefault();
    await apiPut(`${API}/apartments/${editingApt.id}`, editingApt);
    setShowAptEditForm(false);
  };

  const handleUpdateApartmentPayment = async (apt, month, current) => {
    const amount = window.prompt(`Kwota za ${month} ${selectedYear} (${apt.address}):`, current.amount || apt.basePrice);
    if (amount === null) return;
    
    const updatedYearly = { ...apt.yearlyPayments };
    if (!updatedYearly[selectedYear]) updatedYearly[selectedYear] = {};
    updatedYearly[selectedYear][month] = { amount: parseFloat(amount), paid: true };
    
    await apiPut(`${API}/apartments/${apt.id}`, { yearlyPayments: updatedYearly });
  };

  const toggleApartmentPaid = async (apt, month, current) => {
    const updatedYearly = { ...apt.yearlyPayments };
    if (!updatedYearly[selectedYear]) updatedYearly[selectedYear] = {};
    updatedYearly[selectedYear][month] = { ...current, amount: current.amount || apt.basePrice, paid: !current.paid };
    await apiPut(`${API}/apartments/${apt.id}`, { yearlyPayments: updatedYearly });
  };

  const handleApartmentCheckout = async (apt) => {
    if (!window.confirm(`Czy na pewno wymeldować lokatora ${apt.currentTenant?.name}?`)) return;
    const checkoutDate = new Date().toISOString().split('T')[0];
    const archivedTenant = {
      id: Date.now().toString(),
      name: apt.currentTenant.name,
      roomNumber: apt.address, // Use address for full apartments
      price: apt.basePrice,
      checkoutDate,
      type: 'apartment_full',
      paymentHistory: Object.entries(apt.yearlyPayments?.[selectedYear] || {}).map(([m, p]) => ({ month: m, note: `Zapłacono: ${p.amount}` }))
    };

    const history = [...(apt.tenantHistory || []), { ...apt.currentTenant, end: checkoutDate }];
    
    // Save to archive (via /api/data since we don't have a direct archive push yet)
    const updatedArchive = [...data.archive, archivedTenant];
    await apiPut(`${API}/data`, { ...data, archive: updatedArchive }); 
    
    // Update apartment
    await apiPut(`${API}/apartments/${apt.id}`, { currentTenant: null, tenantHistory: history });
  };

  const handleApartmentCheckin = async (apt) => {
    const name = window.prompt("Imię i nazwisko nowego lokatora:");
    if (!name) return;
    const since = window.prompt("Data wprowadzenia (RRRR-MM-DD):", new Date().toISOString().split('T')[0]);
    if (!since) return;
    const deposit = window.prompt("Kwota kaucji (PLN):", apt.basePrice);
    const until = window.prompt("Umowa do (opcjonalnie RRRR-MM-DD):", apt.contractUntil);
    
    await apiPut(`${API}/apartments/${apt.id}`, { 
      currentTenant: { name, since, phone: '', deposit: parseFloat(deposit) || 0 },
      contractUntil: until || ''
    });
  };

  const renderApartments = () => {
    const months = ["Styczeń", "Luty", "Marzec", "Kwiecień", "Maj", "Czerwiec", "Lipiec", "Sierpień", "Wrzesień", "Październik", "Listopad", "Grudzień"];
    const years = ["2026", "2027", "2028", "2029"];
    
    return (
      <div className="apt-wrap">
        <div className="apt-header-top">
          <h2 className="sec-title">🏠 Zarządzanie Mieszkaniami (Całość)</h2>
          <div style={{display: 'flex', gap: '15px', alignItems: 'center'}}>
            <button className="primary-btn" onClick={() => setShowAddAptForm(true)}>+ Dodaj mieszkanie</button>
            <div className="year-sel">
              <span className="ys-lbl">Rok rozliczeniowy:</span>
              {years.map(y => (
                <button key={y} className={`ys-btn ${selectedYear === y ? 'active' : ''}`} onClick={() => setSelectedYear(y)}>{y}</button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid-2">
          {data.apartments.map(apt => (
            <div key={apt.id} className="apt-card">
              <div className="apt-head">
                <div>
                  <h3 className="apt-addr">{apt.address}</h3>
                  <div className="apt-tenant-info">
                    {apt.currentTenant ? (
                      <div className="ati-active">
                        <div className="ati-main">
                          <span className="ati-name">👤 {apt.currentTenant.name}</span>
                          {apt.currentTenant.deposit > 0 && <span className="ati-dep">💰 Kaucja: {apt.currentTenant.deposit} zł</span>}
                          <button className="edit-apt-btn" onClick={() => { setEditingApt({...apt}); setShowAptEditForm(true); }} title="Edytuj dane" style={{marginLeft: '10px', background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.2em'}}>✏️</button>
                        </div>
                        <button className="ati-out-btn" onClick={() => handleApartmentCheckout(apt)}>Wymelduj</button>
                      </div>
                    ) : (
                      <div className="ati-vacant">
                        <button className="ati-in-btn" onClick={() => handleApartmentCheckin(apt)}>+ Zamelduj lokatora</button>
                        {apt.totalBeds && <span className="apt-beds-tag">🛏️ {apt.totalBeds} łóżek</span>}
                      </div>
                    )}
                  </div>
                  {apt.contractUntil && <span className="apt-expiry">⏳ Umowa do: {fmtDate(apt.contractUntil)}</span>}
                </div>
                <div className="apt-price">{apt.basePrice} <small>PLN/mc</small></div>
              </div>
              
              <div className="apt-year-grid">
                {months.map(m => {
                  const yearData = apt.yearlyPayments?.[selectedYear] || {};
                  const p = yearData[m] || { amount: 0, paid: false };
                  return (
                    <div key={m} className={`month-cell ${p.paid ? 'paid' : ''}`} 
                      onClick={() => toggleApartmentPaid(apt, m, p)}>
                      <div className="mc-content">
                        <span className="m-name">{m.slice(0,3)}</span>
                        <span className="m-amt">{p.paid ? p.amount : '-'}</span>
                      </div>
                      <button className="m-edit-btn" title="Edytuj kwotę" onClick={(e) => { e.stopPropagation(); handleUpdateApartmentPayment(apt, m, p); }}>✎</button>
                    </div>
                  );
                })}
              </div>

              <div className="apt-notes">
                <div className="an-title">📝 Notatki / Historia / Usterki</div>
                <textarea 
                  defaultValue={apt.notes} 
                  onBlur={async (e) => {
                    if (e.target.value !== apt.notes) {
                      await apiPut(`${API}/apartments/${apt.id}`, { notes: e.target.value });
                    }
                  }}
                  placeholder="Wpisz notatki dotyczące mieszkania, terminy przeglądów, numery liczników..."
                />
              </div>
              <div className="apt-hint">Kliknij miesiąc: Zapłacone/Niezapłacone | Kliknij ✎: Zmień kwotę</div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // ═══ MAINTENANCE ═══
  const renderMaintenance = () => (
    <div className="maint-wrap">
      <div className="maint-header">
        <h2 className="sec-title">🛠️ Usterki i Notatki techniczne</h2>
        <button className="primary-btn" onClick={() => setShowIssueForm(true)}>+ Dodaj zgłoszenie</button>
      </div>
      <div className="maint-grid">
        {data.maintenance.length === 0 && <p className="muted">Wszystko sprawne! Brak aktywnych zgłoszeń.</p>}
        {data.maintenance.map(m => (
          <div key={m.id} className={`maint-card ${m.status}`}>
            <div className="mc-head">
              <span className={`m-badge ${m.priority}`}>{m.priority === 'high' ? 'PILNE' : m.priority === 'medium' ? 'Ważne' : 'Niskie'}</span>
              <span className="mc-room">Pokój {m.roomNumber || 'Wspólne'}</span>
              <button onClick={() => { setEditingIssue({...m}); setShowIssueEditForm(true); }} title="Edytuj treść" style={{marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.2em'}}>✏️</button>
            </div>
            <h3 className="mc-title">{m.title}</h3>
            <p className="mc-desc">{m.description}</p>
            <div className="mc-meta">Dodano: {new Date(m.createdAt).toLocaleDateString('pl-PL')}</div>
            <div className="mc-foot">
              <select value={m.status} onChange={e => handleUpdateIssue(m.id, { status: e.target.value })} className="mc-status-sel">
                <option value="pending">Do zrobienia</option>
                <option value="in_progress">W trakcie</option>
                <option value="done">Zrobione</option>
              </select>
              <button className="mc-del" onClick={() => handleDeleteIssue(m.id)}>🗑️</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  // ═══ RENDER ═══
  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-left">
          <h1 className="brand"><span className="brand-icon">⬡</span>Hostel<span className="brand-hi">Pro</span></h1>
          <span className="brand-addr">ul. Wyszyńskiego 12</span>
        </div>
        <nav className="topbar-nav">
          <button className={activeTab === 'current' ? 'active' : ''} onClick={() => setActiveTab('current')}>⊞ Pokoje</button>
          <button className={activeTab === 'apartments' ? 'active' : ''} onClick={() => setActiveTab('apartments')}>🏠 Mieszkania</button>
          <button className={activeTab === 'calendar' ? 'active' : ''} onClick={() => setActiveTab('calendar')}>📅 Grafik</button>
          <button className={activeTab === 'archive' ? 'active' : ''} onClick={() => setActiveTab('archive')}>⊟ Archiwum</button>
          <button className={activeTab === 'maint' ? 'active' : ''} onClick={() => setActiveTab('maint')}>🛠️ Usterki</button>
        </nav>
        <div className="topbar-actions">
          <button className="undo-btn" onClick={handleUndo} disabled={!lastState} style={{ opacity: lastState ? 1 : 0.3 }}>↩ Cofnij</button>
          <button className="primary-btn" onClick={() => setShowAddForm(true)}>+ Nowy lokator</button>
        </div>
      </header>

      <main className="main">
        {activeTab === 'current' && (
          <>
            <div className="location-switcher" style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
              <div style={{display: 'flex', gap: '10px'}}>
                {locations.map(l => (
                  <button 
                    key={l.id} 
                    className={`loc-tab ${selectedLocationId === l.id ? 'active' : ''}`}
                    onClick={() => setSelectedLocationId(l.id)}
                  >
                    <span className="loc-icon">📍</span>
                    <div className="loc-info">
                      <span className="loc-name">{l.name}</span>
                      <span className="loc-count">{l.rooms.length} pokoi</span>
                    </div>
                  </button>
                ))}
              </div>
              <button className="primary-btn" onClick={() => setShowAddRoomForm(true)}>+ Dodaj pokój</button>
            </div>
            <div className="grid-4">{currentRooms.map(room => renderRoomCards(room))}</div>
          </>
        )}
        {activeTab === 'apartments' && renderApartments()}
        {activeTab === 'calendar' && renderCalendar()}
        {activeTab === 'archive' && renderArchive()}
        {activeTab === 'maint' && renderMaintenance()}
      </main>

      {activeTab === 'current' && (
        <footer className="sumbar">
          <div className="sum-item"><span className="sum-lbl">Przychód</span><span className="sum-val sv-income">{totalIncome.toLocaleString('pl-PL')} zł</span></div>
          <div className="sum-div" />
          <div className="sum-item"><span className="sum-lbl">Opłacone</span><span className="sum-val sv-emerald">{paidIncome.toLocaleString('pl-PL')} zł</span></div>
          <div className="sum-div" />
          <div className="sum-item"><span className="sum-lbl">Do zapłaty</span><span className="sum-val sv-unpaid">{unpaidIncome.toLocaleString('pl-PL')} zł</span></div>
          <div className="sum-div" />
          <div className="sum-item"><span className="sum-lbl">Zajęte</span><span className="sum-val sv-occ">{occBeds}<small>/{totalBeds}</small></span></div>
          <div className="sum-div" />
          <div className="sum-item"><span className="sum-lbl">Wolne</span><span className="sum-val sv-free">{freeBeds}</span></div>
        </footer>
      )}

      {/* ═══ MODALS (New ISSUE) ═══ */}
      {showIssueForm && (
        <div className="overlay" onClick={() => setShowIssueForm(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="m-head"><h2>Nowe zgłoszenie usterki</h2><button className="m-close" onClick={() => setShowIssueForm(false)}>✕</button></div>
            <form onSubmit={handleAddIssue} className="m-form">
              <div className="fg">
                <Field label="Tytuł usterki *" value={newIssue.title} onChange={v => setNewIssue({...newIssue, title: v})} required />
                <Field label="Pokój (puste = wspólne)" value={newIssue.roomNumber} onChange={v => setNewIssue({...newIssue, roomNumber: v})} />
                <Field label="Opis" type="textarea" value={newIssue.description} onChange={v => setNewIssue({...newIssue, description: v})} span2 />
                <Field label="Priorytet" type="select" value={newIssue.priority} onChange={v => setNewIssue({...newIssue, priority: v})}
                  options={[{v:'low',l:'Niski'},{v:'medium',l:'Ważne'},{v:'high',l:'PILNE'}]} />
              </div>
              <div className="m-foot"><button type="submit" className="primary-btn">Dodaj zgłoszenie</button></div>
            </form>
          </div>
        </div>
      )}

      {/* ═══ ADD GUEST / EDIT GUEST MODALS (EXISTING) ═══ */}
      {showAddForm && (
        <div className="overlay" onClick={() => setShowAddForm(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="m-head"><h2>Nowy lokator</h2><button className="m-close" onClick={() => setShowAddForm(false)}>✕</button></div>
            <form onSubmit={handleAddGuest} className="m-form">
              <div className="fg">
                <Field label="Imię i Nazwisko *" value={newGuest.name} onChange={v => setNewGuest({...newGuest, name: v})} required />
                <Field label="Pokój" type="select" value={newGuest.roomNumber} onChange={v => setNewGuest({...newGuest, roomNumber: v})}
                  options={currentLoc.rooms.map(r => ({ v: r.number, l: `Pokój ${r.number}` }))} />
                <Field label="Kwota (PLN) *" type="number" value={newGuest.price} onChange={v => setNewGuest({...newGuest, price: v})} required />
                <Field label="Termin płatności *" type="date" value={newGuest.deadline} onChange={v => setNewGuest({...newGuest, deadline: v})} required />
                <Field label="Data wprowadzenia" type="date" value={newGuest.moveInDate} onChange={v => setNewGuest({...newGuest, moveInDate: v})} />
                <Field label="Kaucja (PLN)" type="number" value={newGuest.depositAmount} onChange={v => setNewGuest({...newGuest, depositAmount: v})} />
                <Field label="Nr telefonu" type="tel" value={newGuest.phone} onChange={v => setNewGuest({...newGuest, phone: v})} />
                <Field label="Liczba osób" type="number" value={newGuest.peopleCount} onChange={v => setNewGuest({...newGuest, peopleCount: v})} />
                <Field label="Notatki" type="textarea" value={newGuest.notes} onChange={v => setNewGuest({...newGuest, notes: v})} span2 />
              </div>
              <div className="m-foot"><button type="submit" className="primary-btn">Zamelduj</button></div>
            </form>
          </div>
        </div>
      )}

      {showEditForm && editingGuest && (
        <div className="overlay" onClick={() => setShowEditForm(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="m-head"><h2>Edytuj: {editingGuest.name}</h2><button className="m-close" onClick={() => setShowEditForm(false)}>✕</button></div>
            <form onSubmit={handleUpdateGuest} className="m-form">
              <div className="fg">
                <Field label="Imię i Nazwisko *" value={editingGuest.name || ''} onChange={v => setEditingGuest({...editingGuest, name: v})} required />
                <Field label="Pokój" type="select" value={editingGuest.roomNumber || ''} onChange={v => setEditingGuest({...editingGuest, roomNumber: v})}
                  options={currentLoc.rooms.map(r => ({ v: r.number, l: `Pokój ${r.number}` }))} />
                <Field label="Kwota (PLN) *" type="number" value={editingGuest.price || ''} onChange={v => setEditingGuest({...editingGuest, price: v})} required />
                <Field label="Termin płatności *" type="date" value={editingGuest.deadline || ''} onChange={v => setEditingGuest({...editingGuest, deadline: v})} required />
                <Field label="Następna kwota (PLN)" type="number" value={editingGuest.nextPaymentAmount || ''} onChange={v => setEditingGuest({...editingGuest, nextPaymentAmount: v})} />
                <Field label="Następny termin" type="date" value={editingGuest.nextPaymentDate || ''} 
                  onChange={v => setEditingGuest({...editingGuest, nextPaymentDate: v, deadline: v})} />
                <Field label="Data wprowadzenia" type="date" value={editingGuest.moveInDate || ''} onChange={v => setEditingGuest({...editingGuest, moveInDate: v})} />
                <Field label="Kaucja (PLN)" type="number" value={editingGuest.depositAmount || ''} onChange={v => setEditingGuest({...editingGuest, depositAmount: v})} />
                <Field label="Nr telefonu" type="tel" value={editingGuest.phone || ''} onChange={v => setEditingGuest({...editingGuest, phone: v})} />
                <Field label="Liczba osób" type="number" value={editingGuest.peopleCount || ''} onChange={v => setEditingGuest({...editingGuest, peopleCount: v})} />
                <Field label="Notatki" type="textarea" value={editingGuest.notes || ''} onChange={v => setEditingGuest({...editingGuest, notes: v})} span2 />
              </div>
              <div className="m-foot"><button type="submit" className="primary-btn">Zapisz</button></div>
            </form>
          </div>
        </div>
      )}

      {showRoomEditForm && editingRoom && (
        <div className="overlay" onClick={() => setShowRoomEditForm(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="m-head"><h2>Zarządzaj: Pokój {editingRoom.number}</h2><button className="m-close" onClick={() => setShowRoomEditForm(false)}>✕</button></div>
            <form onSubmit={handleSaveRoomDetails} className="m-form">
              <div className="fg">
                <Field label="Wyposażenie" type="textarea" value={editingRoom.features || ''} 
                  onChange={v => setEditingRoom({...editingRoom, features: v})} span2 />
                <Field label="Status pokoju" type="select" value={editingRoom.status || 'clean'} 
                  onChange={v => setEditingRoom({...editingRoom, status: v})}
                  options={[
                    {v:'clean',l:'Czysty ✨'},
                    {v:'dirty',l:'Do sprzątania 🧹'},
                    {v:'cleaning',l:'W trakcie sprzątania 🫧'},
                    {v:'other',l:'Inne (wpisz własny) 🛠️'}
                  ]} />
                {editingRoom.status === 'other' && (
                  <Field label="Opisz co trzeba zrobić" value={editingRoom.customStatus || ''} 
                    onChange={v => setEditingRoom({...editingRoom, customStatus: v})} />
                )}
                <Field label="Liczba łóżek" type="number" value={editingRoom.totalBeds} 
                  onChange={v => setEditingRoom({...editingRoom, totalBeds: parseInt(v)})} />
              </div>
              <div className="m-foot">
                <button type="submit" className="primary-btn">Zapisz zmiany</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ═══ APARTMENT EDIT MODAL ═══ */}
      {showAptEditForm && editingApt && (
        <div className="overlay" onClick={() => setShowAptEditForm(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="m-head"><h2>Edytuj: {editingApt.address}</h2><button className="m-close" onClick={() => setShowAptEditForm(false)}>✕</button></div>
            <form onSubmit={handleSaveApt} className="m-form">
              <div className="fg">
                <Field label="Adres / Nazwa" value={editingApt.address || ''} onChange={v => setEditingApt({...editingApt, address: v})} required />
                <Field label="Cena bazowa (PLN)" type="number" value={editingApt.basePrice || ''} onChange={v => setEditingApt({...editingApt, basePrice: v})} required />
                <Field label="Umowa do" type="date" value={editingApt.contractUntil || ''} onChange={v => setEditingApt({...editingApt, contractUntil: v})} />
                
                {editingApt.currentTenant && (
                  <>
                    <Field label="Imię i nazwisko najemcy" value={editingApt.currentTenant.name || ''} 
                      onChange={v => setEditingApt({...editingApt, currentTenant: {...editingApt.currentTenant, name: v}})} required />
                    <Field label="Data wprowadzenia" type="date" value={editingApt.currentTenant.since || ''} 
                      onChange={v => setEditingApt({...editingApt, currentTenant: {...editingApt.currentTenant, since: v}})} />
                    <Field label="Kaucja (PLN)" type="number" value={editingApt.currentTenant.deposit || ''} 
                      onChange={v => setEditingApt({...editingApt, currentTenant: {...editingApt.currentTenant, deposit: v}})} />
                    <Field label="Nr telefonu" type="tel" value={editingApt.currentTenant.phone || ''} 
                      onChange={v => setEditingApt({...editingApt, currentTenant: {...editingApt.currentTenant, phone: v}})} />
                  </>
                )}
              </div>
              <div className="m-foot"><button type="submit" className="primary-btn">Zapisz</button></div>
            </form>
          </div>
        </div>
      )}

      {/* ═══ NEW MODALS (MAINTENANCE EDIT, ADD ROOM, ADD APT) ═══ */}
      {showIssueEditForm && editingIssue && (
        <div className="overlay" onClick={() => setShowIssueEditForm(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="m-head"><h2>Edytuj usterkę</h2><button className="m-close" onClick={() => setShowIssueEditForm(false)}>✕</button></div>
            <form onSubmit={handleEditIssueSave} className="m-form">
              <div className="fg">
                <Field label="Tytuł usterki *" value={editingIssue.title} onChange={v => setEditingIssue({...editingIssue, title: v})} required />
                <Field label="Pokój (puste = wspólne)" value={editingIssue.roomNumber} onChange={v => setEditingIssue({...editingIssue, roomNumber: v})} />
                <Field label="Opis" type="textarea" value={editingIssue.description} onChange={v => setEditingIssue({...editingIssue, description: v})} span2 />
                <Field label="Priorytet" type="select" value={editingIssue.priority} onChange={v => setEditingIssue({...editingIssue, priority: v})}
                  options={[{v:'low',l:'Niski'},{v:'medium',l:'Ważne'},{v:'high',l:'PILNE'}]} />
              </div>
              <div className="m-foot"><button type="submit" className="primary-btn">Zapisz</button></div>
            </form>
          </div>
        </div>
      )}

      {showAddRoomForm && (
        <div className="overlay" onClick={() => setShowAddRoomForm(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="m-head"><h2>Dodaj nowy pokój</h2><button className="m-close" onClick={() => setShowAddRoomForm(false)}>✕</button></div>
            <form onSubmit={handleAddRoom} className="m-form">
              <div className="fg">
                <Field label="Numer/Nazwa pokoju *" value={newRoom.number} onChange={v => setNewRoom({...newRoom, number: v})} required />
                <Field label="Pojemność (liczba łóżek) *" type="number" value={newRoom.totalBeds} onChange={v => setNewRoom({...newRoom, totalBeds: parseInt(v) || 1})} required />
                <Field label="Wyposażenie" type="textarea" value={newRoom.features} onChange={v => setNewRoom({...newRoom, features: v})} span2 />
              </div>
              <div className="m-foot"><button type="submit" className="primary-btn">Dodaj pokój</button></div>
            </form>
          </div>
        </div>
      )}

      {showAddAptForm && (
        <div className="overlay" onClick={() => setShowAddAptForm(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="m-head"><h2>Dodaj nowe mieszkanie</h2><button className="m-close" onClick={() => setShowAddAptForm(false)}>✕</button></div>
            <form onSubmit={handleAddApt} className="m-form">
              <div className="fg">
                <Field label="Adres / Nazwa *" value={newApt.address} onChange={v => setNewApt({...newApt, address: v})} required />
                <Field label="Cena bazowa (PLN) *" type="number" value={newApt.basePrice} onChange={v => setNewApt({...newApt, basePrice: v})} required />
                <Field label="Umowa do" type="date" value={newApt.contractUntil} onChange={v => setNewApt({...newApt, contractUntil: v})} />
              </div>
              <div className="m-foot"><button type="submit" className="primary-btn">Dodaj mieszkanie</button></div>
            </form>
          </div>
        </div>
      )}

      {showMoveForm && movingGuest && (
        <div className="overlay" onClick={() => { setShowMoveForm(false); setMovingGuest(null); }}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="m-head">
              <h2>Przenieś gościa: {movingGuest.name}</h2>
              <button className="m-close" onClick={() => { setShowMoveForm(false); setMovingGuest(null); }}>✕</button>
            </div>
            <div className="m-info-box" style={{marginBottom: '20px', padding: '10px', background: 'rgba(255,255,255,0.05)', borderRadius: '8px'}}>
              Zmień pokój lokatora bez zmiany terminów płatności i historii.
            </div>
            <form onSubmit={handleMoveGuest} className="m-form">
              <div className="fg">
                <Field 
                  label="Budynek docelowy" 
                  type="select" 
                  value={movingGuest.locationId} 
                  onChange={v => {
                    const firstRoom = locations.find(l => l.id === v)?.rooms[0]?.number || '';
                    setMovingGuest({...movingGuest, locationId: v, roomNumber: firstRoom});
                  }}
                  options={locations.map(l => ({ v: l.id, l: l.name }))} 
                />
                <Field 
                  label="Pokój docelowy" 
                  type="select" 
                  value={movingGuest.roomNumber} 
                  onChange={v => setMovingGuest({...movingGuest, roomNumber: v})}
                  options={(locations.find(l => l.id === movingGuest.locationId)?.rooms || []).map(r => {
                    const roomRentals = data.rentals.filter(rt => rt.roomNumber === r.number && rt.locationId === movingGuest.locationId && rt.id !== movingGuest.id);
                    const occ = roomRentals.reduce((s, rt) => s + (parseInt(rt.peopleCount) || 1), 0);
                    const cap = r.totalBeds || 0;
                    return { v: r.number, l: `Pokój ${r.number} (${occ}/${cap} os.)` };
                  })} 
                />
              </div>
              <div className="m-foot" style={{marginTop: '20px'}}>
                <button type="submit" className="primary-btn" style={{width: '100%'}}>Potwierdź przeniesienie</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

const Field = ({ label, type = 'text', value, onChange, required, options, span2 }) => (
  <div className={`field ${span2 ? 'span-2' : ''}`}>
    <label>{label}</label>
    {type === 'textarea' ? <textarea value={value} onChange={e => onChange(e.target.value)} /> :
     type === 'select' ? <select value={value} onChange={e => onChange(e.target.value)}>{options.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}</select> :
     <input type={type} value={value} onChange={e => onChange(e.target.value)} required={required} />}
  </div>
);

export default App;
