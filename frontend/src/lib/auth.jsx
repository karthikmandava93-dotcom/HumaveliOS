import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, clearLegacyTokens } from './api';

const AuthContext = createContext({user:null,loading:true,isAuthenticated:false,login:async()=>{},logout:async()=>{},refreshUser:async()=>{}});
export function AuthProvider({children}) {
  const [user,setUser]=useState(null);
  const [loading,setLoading]=useState(true);
  const generation=useRef(0);
  const refreshUser=useCallback(async()=>{
    const current=++generation.current;
    try {
      const me=await apiRequest('/auth/me',{auth:false});
      if(current===generation.current)setUser(me);
      return me;
    } catch {
      if(current===generation.current)setUser(null);
      return null;
    } finally {if(current===generation.current)setLoading(false);}
  },[]);
  useEffect(()=>{
    clearLegacyTokens();
    const expired=()=>{generation.current++;setUser(null);setLoading(false);};
    window.addEventListener('humavelios:session-expired',expired);
    refreshUser();
    return ()=>{generation.current++;window.removeEventListener('humavelios:session-expired',expired);};
  },[refreshUser]);
  const login=useCallback(async(identifier,password,mfaCode='')=>{
    generation.current++;
    await apiRequest('/auth/login',{method:'POST',auth:false,body:{identifier,password,session_mode:'cookie',...(mfaCode?{mfa_code:mfaCode}:{})}});
    clearLegacyTokens();
    const me=await apiRequest('/auth/me',{auth:false});
    setUser(me);setLoading(false);
    return me;
  },[]);
  const logout=useCallback(async()=>{
    try {await apiRequest('/auth/logout',{method:'POST',auth:false});}
    catch(err){if(err.status!==401)throw err;}
    generation.current++;clearLegacyTokens();setUser(null);setLoading(false);
  },[]);
  const value=useMemo(()=>({user,loading,isAuthenticated:Boolean(user),login,logout,refreshUser}),[user,loading,login,logout,refreshUser]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth(){return useContext(AuthContext);}
