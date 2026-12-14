
import { useState, useEffect, useCallback } from "react";
import "./App.css";
import { supabase } from "./lib/supabase";

const authInputStyle = {
  width: "100%",
  padding: "13px",
  border: "1px solid #d8deea",
  borderRadius: "9px",
  fontSize: "14px",
  boxSizing: "border-box",
  outline: "none"
};

function App() {
  const [user, setUser] = useState(null);
  const [fullName, setFullName] = useState("");
  const [profileName, setProfileName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [members, setMembers] = useState([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersError, setMembersError] = useState("");

  const [isSignup, setIsSignup] = useState(true);
  const [loading, setLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authMessage, setAuthMessage] = useState("");

  const inviteToken = new URLSearchParams(
    window.location.search
  ).get("invite");

  const [activeChat, setActiveChat] = useState("group");
  const [messages, setMessages] = useState({ group: [] });
  const [message, setMessage] = useState("");
  const [dark, setDark] = useState(false);
  const [search, setSearch] = useState("");

  // LOGIN SESSION
  useEffect(() => {
    async function checkSession() {
      const { data } = await supabase.auth.getSession();
      setUser(data.session?.user || null);
      setLoading(false);
    }

    checkSession();

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null);
    });

    return () => subscription.unsubscribe();
  }, []);

  // LOAD PROFILE
  useEffect(() => {
    async function loadProfile() {
      if (!user) {
        setProfileName("");
        return;
      }

      const { data, error } = await supabase
        .from("workspace_members")
        .select("full_name")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) {
        console.error("Profile error:", error.message);
      }

      setProfileName(
        data?.full_name ||
        user.user_metadata?.full_name ||
        user.email ||
        "Employee"
      );
    }

    loadProfile();
  }, [user]);

  // LOAD EMPLOYEES
  const loadMembers = useCallback(async () => {
    if (!user) return;

    setMembersLoading(true);
    setMembersError("");

    try {
      const { data, error } = await supabase
        .from("workspace_members")
        .select("user_id, full_name")
        .order("full_name");

      console.log("EMPLOYEE DATA:", data);
      console.log("EMPLOYEE ERROR:", error);

      if (error) throw error;

      const colors = [
        "#2878F0",
        "#8B65D9",
        "#159B85",
        "#E58A48",
        "#D65D85",
        "#5586A8"
      ];

      const employeeList = (data || []).map((member, index) => {
        const name = member.full_name || "Employee";

        return {
          id: member.user_id,
          name,
          role: "Employee",
          initials: name
            .split(" ")
            .filter(Boolean)
            .map((word) => word[0])
            .join("")
            .slice(0, 2)
            .toUpperCase(),
          color: colors[index % colors.length],
          online: member.user_id === user.id
        };
      });

      setMembers(employeeList);
    } catch (error) {
      console.error("Members loading error:", error);
      setMembersError(error.message || "Unable to load employees.");
      setMembers([]);
    } finally {
      setMembersLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  // HASH INVITATION TOKEN
  async function hashToken(token) {
    const buffer = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(token)
    );

    return Array.from(new Uint8Array(buffer))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  }

  // ACCEPT INVITATION
  async function acceptInvitation(name) {
    if (!inviteToken) {
      throw new Error("Please use a valid invitation link.");
    }

    const tokenHash = await hashToken(inviteToken);

    const { error } = await supabase.rpc(
      "accept_workspace_invite",
      {
        p_token_hash: tokenHash,
        p_full_name: name.trim()
      }
    );

    if (error) throw error;
  }

  // SIGNUP
  async function handleSignup(e) {
    e.preventDefault();
    setAuthError("");
    setAuthMessage("");

    if (!inviteToken) {
      setAuthError("Please open a valid ISPier invitation link.");
      return;
    }

    if (!fullName.trim() || !email.trim() || !password) {
      setAuthError("Please fill in all fields.");
      return;
    }

    if (password.length < 6) {
      setAuthError("Password must be at least 6 characters.");
      return;
    }

    setAuthLoading(true);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: { full_name: fullName.trim() }
        }
      });

      if (error) throw error;

      if (!data.session) {
        setAuthMessage(
          "Account created. Email confirmation may still be enabled in Supabase."
        );
        return;
      }

      await acceptInvitation(fullName);
      setUser(data.user);
      setAuthMessage("Welcome to ISPier Connect!");
    } catch (error) {
      setAuthError(error.message || "Signup failed.");
    } finally {
      setAuthLoading(false);
    }
  }

  // LOGIN
  async function handleLogin(e) {
    e.preventDefault();
    setAuthError("");
    setAuthMessage("");
    setAuthLoading(true);

    try {
      const { data, error } =
        await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password
        });

      if (error) throw error;

      if (inviteToken) {
        await acceptInvitation(
          data.user.user_metadata?.full_name || data.user.email
        );
      }

      setUser(data.user);
    } catch (error) {
      setAuthError(error.message || "Login failed.");
    } finally {
      setAuthLoading(false);
    }
  }

  // LOGOUT
  async function handleLogout() {
    await supabase.auth.signOut();
    setUser(null);
    setPassword("");
    setEmail("");
    setShowPassword(false);
    setMembers([]);
  }

  // LOAD GROUP MESSAGES AND SENDER NAMES
  const loadGroupMessages = useCallback(async () => {
    if (!user) return;

    const { data, error } = await supabase
      .from("messages")
      .select("*")
      .eq("conversation_id", "group")
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Messages loading error:", error.message);
      return;
    }

    const senderIds = [
      ...new Set((data || []).map((msg) => msg.sender_id))
    ];

    let profileMap = {};

    if (senderIds.length) {
      const { data: profiles, error: profileError } = await supabase
        .from("workspace_members")
        .select("user_id, full_name")
        .in("user_id", senderIds);

      if (profileError) {
        console.error("Sender profile error:", profileError.message);
      }

      (profiles || []).forEach((profile) => {
        profileMap[profile.user_id] = profile.full_name;
      });
    }

    setMessages((prev) => ({
      ...prev,
      group: (data || []).map((msg) => {
        const senderName =
          profileMap[msg.sender_id] ||
          (msg.sender_id === user.id ? profileName : "Employee");

        return {
          id: msg.id,
          text: msg.content,
          time: new Date(msg.created_at).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit"
          }),
          mine: msg.sender_id === user.id,
          senderName,
          senderInitial: senderName.charAt(0).toUpperCase()
        };
      })
    }));
  }, [user, profileName]);

  // REAL-TIME GROUP CHAT
  useEffect(() => {
    if (!user || activeChat !== "group") return;

    loadGroupMessages();

    const channel = supabase
      .channel("group-chat-messages")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "messages",
          filter: "conversation_id=eq.group"
        },
        () => loadGroupMessages()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, activeChat, loadGroupMessages]);

  // SEND MESSAGE
  async function sendMessage(e) {
    e.preventDefault();

    if (!message.trim()) return;

    if (activeChat === "group") {
      const { error } = await supabase
        .from("messages")
        .insert({
          sender_id: user.id,
          content: message.trim(),
          conversation_id: "group"
        });

      if (error) {
        alert("Message send nahi hua: " + error.message);
        return;
      }

      setMessage("");
      return;
    }

    setMessage("");
    alert("Direct messaging abhi connect nahi hua hai.");
  }

  const currentMember = members.find(
    (member) => member.id === activeChat
  );

  const currentMessages = messages[activeChat] || [];

  const filteredMembers = members.filter((member) =>
    member.name.toLowerCase().includes(search.toLowerCase())
  );

  // LOADING
  if (loading) {
    return (
      <div style={{ padding: 40, textAlign: "center" }}>
        Loading ISPier Connect...
      </div>
    );
  }

  // LOGIN AND SIGNUP
  if (!user) {
    return (
      <div style={{
        minHeight: "100vh",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        background: "#f3f6fc",
        padding: 20,
        fontFamily: "Arial, sans-serif"
      }}>
        <div style={{
          width: "100%",
          maxWidth: 420,
          background: "white",
          padding: 32,
          borderRadius: 18,
          boxShadow: "0 10px 40px rgba(0,0,0,0.08)"
        }}>

          {/* LOGIN PAGE LOGO */}
          <div style={{
            textAlign: "center",
            marginBottom: 28
          }}>
            <img
              src="/ispier-logo.jpg"
              alt="ISPier Logo"
              style={{
                width: 75,
                height: 75,
                objectFit: "contain",
                borderRadius: 12,
                display: "block",
                margin: "0 auto 12px"
              }}
            />

            <h1 style={{ color: "#2878F0", marginBottom: 5 }}>
              ISPier Connect
            </h1>

            <p style={{ color: "#777", fontSize: 13 }}>
              TEAM WORKSPACE
            </p>
          </div>

          <h2 style={{ marginBottom: 8 }}>
            {isSignup ? "Create your account" : "Welcome back"}
          </h2>

          <p style={{ color: "#777", fontSize: 14, marginBottom: 24 }}>
            {isSignup
              ? "Join your team using an invitation link."
              : "Login to your team workspace."}
          </p>

          <form onSubmit={isSignup ? handleSignup : handleLogin}>
            {isSignup && (
              <div style={{ marginBottom: 17 }}>
                <label>Full Name</label>
                <input
                  style={authInputStyle}
                  placeholder="Enter your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
            )}

            <div style={{ marginBottom: 17 }}>
              <label>Email Address</label>
              <input
                style={authInputStyle}
                type="email"
                placeholder="Enter your email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div style={{ marginBottom: 20 }}>
              <label>Password</label>

              <div style={{ position: "relative" }}>
                <input
                  style={{ ...authInputStyle, paddingRight: "65px" }}
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />

                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={{
                    position: "absolute",
                    right: 12,
                    top: "50%",
                    transform: "translateY(-50%)",
                    border: "none",
                    background: "transparent",
                    color: "#2878F0",
                    cursor: "pointer",
                    fontWeight: "bold"
                  }}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            {authError && (
              <p style={{ color: "#d93025", fontSize: 13 }}>
                {authError}
              </p>
            )}

            {authMessage && (
              <p style={{ color: "#16834a", fontSize: 13 }}>
                {authMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={authLoading}
              style={{
                width: "100%",
                padding: 14,
                background: "#2878F0",
                color: "white",
                border: "none",
                borderRadius: 9,
                fontSize: 15,
                fontWeight: "bold",
                cursor: "pointer"
              }}
            >
              {authLoading
                ? "Please wait..."
                : isSignup
                  ? "Create Account"
                  : "Login"}
            </button>
          </form>

          <p style={{
            textAlign: "center",
            marginTop: 22,
            fontSize: 14
          }}>
            {isSignup
              ? "Already have an account?"
              : "Don't have an account?"}{" "}

            <button
              onClick={() => {
                setIsSignup(!isSignup);
                setAuthError("");
                setAuthMessage("");
                setShowPassword(false);
              }}
              style={{
                border: "none",
                background: "none",
                color: "#2878F0",
                cursor: "pointer",
                fontWeight: "bold"
              }}
            >
              {isSignup ? "Log in" : "Create account"}
            </button>
          </p>
        </div>
      </div>
    );
  }

  // DASHBOARD
  return (
    <div className={dark ? "app dark" : "app"}>
      <aside className="sidebar">

        {/* SIDEBAR BRAND LOGO */}
        <div className="brand">
          <img
            src="/ispier-logo.jpg"
            alt="ISPier Logo"
            className="brand-logo"
            style={{
              width: 65,
              height: 55,
              objectFit: "contain",
              display: "block",
              flexShrink: 0
            }}
          />

          <div>
            <h2>ISPier <span>Connect</span></h2>
            <p>TEAM WORKSPACE</p>
          </div>
        </div>

        <div className="workspace-label">WORKSPACE</div>

        <button
          className={activeChat === "group" ? "nav-item active" : "nav-item"}
          onClick={() => setActiveChat("group")}
        >
          <span className="nav-icon">▦</span>
          Team Group Chat
          <span className="group-badge">{members.length}</span>
        </button>

        <div className="section-heading">
          <span>DIRECT MESSAGES</span>

          <button
            onClick={loadMembers}
            title="Refresh employees"
            style={{
              border: "none",
              background: "transparent",
              cursor: "pointer",
              color: "inherit"
            }}
          >
            ↻
          </button>
        </div>

        <div className="search-box">
          <span>⌕</span>

          <input
            placeholder="Search members..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="member-list">
          {membersLoading && (
            <p style={{ padding: 12, fontSize: 13 }}>
              Loading employees...
            </p>
          )}

          {membersError && (
            <p style={{ padding: 12, fontSize: 12, color: "#d93025" }}>
              {membersError}
            </p>
          )}

          {!membersLoading && !membersError &&
            filteredMembers.map((member) => (
              <button
                key={member.id}
                className={
                  activeChat === member.id
                    ? "member-item selected"
                    : "member-item"
                }
                onClick={() => setActiveChat(member.id)}
              >
                <div className="avatar" style={{ background: member.color }}>
                  {member.initials}
                  <span className="offline-dot" />
                </div>

                <div className="member-info">
                  <strong>{member.name}</strong>
                  <span>{member.id === user.id ? "You" : member.role}</span>
                </div>
              </button>
            ))}

          {!membersLoading && !membersError &&
            filteredMembers.length === 0 && (
              <p style={{ padding: 12, fontSize: 13, color: "#999" }}>
                No employees found.
              </p>
            )}
        </div>

        <div className="sidebar-bottom">
          <div className="sidebar-profile">
            <div className="avatar my-avatar">
              {(profileName || "Y").charAt(0).toUpperCase()}
            </div>

            <div>
              <strong>{profileName || "Your Profile"}</strong>
              <span>{user.email}</span>
            </div>

            <button
              onClick={handleLogout}
              title="Logout"
              style={{ marginLeft: "auto", cursor: "pointer" }}
            >
              ↪
            </button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <span className="topbar-label">MESSAGES</span>
            <span className="topbar-divider">/</span>

            <strong>
              {activeChat === "group"
                ? "Team Group Chat"
                : currentMember?.name || "Employee"}
            </strong>
          </div>

          <div className="topbar-actions">
            <button className="icon-button" title="Search">
              ⌕
            </button>

            <button
              className="icon-button theme-button"
              onClick={() => setDark(!dark)}
              title="Change theme"
            >
              {dark ? "☀" : "☾"}
            </button>

            <div className="top-avatar">
              {(profileName || "Y").charAt(0).toUpperCase()}
            </div>
          </div>
        </header>

        <section className="chat-area">
          <div className="chat-header">
            <div className="chat-heading">
              <div className="chat-main-icon">
                {activeChat === "group"
                  ? "▦"
                  : currentMember?.initials || "E"}
              </div>

              <div>
                <h2>
                  {activeChat === "group"
                    ? "ISPier Team"
                    : currentMember?.name || "Employee"}
                </h2>

                <p>
                  {activeChat === "group"
                    ? "Team conversations"
                    : "Employee"}
                </p>
              </div>
            </div>

            <button className="chat-menu">•••</button>
          </div>

          <div className="messages-area">
            <div className="date-divider">
              <span>CONVERSATION</span>
            </div>

            {currentMessages.map((msg) => (
              <div
                key={msg.id}
                className={msg.mine ? "message-row mine" : "message-row"}
              >
                <div className="message-avatar">
                  {msg.senderInitial || msg.senderName?.charAt(0) || "E"}
                </div>

                <div className="message-content">
                  {activeChat === "group" && (
                    <span className="sender-name">
                      {msg.senderName || "Employee"}
                    </span>
                  )}

                  <div className="message-bubble">{msg.text}</div>
                  <span className="message-time">{msg.time}</span>
                </div>
              </div>
            ))}

            {currentMessages.length === 0 && (
              <div className="empty-chat">
                <div>💬</div>
                <h3>Start a conversation</h3>
                <p>Send your first message to your team.</p>
              </div>
            )}
          </div>

          <div className="composer-wrapper">
            <form className="message-composer" onSubmit={sendMessage}>
              <button
                type="button"
                className="attach-button"
                title="Attachment coming soon"
              >
                +
              </button>

              <input
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write a message..."
              />

              <button type="button" className="emoji-button">
                ☺
              </button>

              <button
                type="submit"
                className="send-button"
                disabled={!message.trim()}
              >
                Send <span>➤</span>
              </button>
            </form>

            <p className="composer-hint">
              Press Enter to send your message
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
