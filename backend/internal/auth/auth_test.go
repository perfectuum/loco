package auth

import (
	"testing"
)

func TestPasswordAndJWT(t *testing.T) {
	mgr, err := NewManager("test-secret-at-least-16-chars")
	if err != nil {
		t.Fatal(err)
	}
	hash, err := HashPassword("loco2026")
	if err != nil {
		t.Fatal(err)
	}
	if !VerifyPassword(hash, "loco2026") {
		t.Fatal("expected password to match")
	}
	if VerifyPassword(hash, "wrong") {
		t.Fatal("expected wrong password to fail")
	}
	tok, _, err := mgr.IssueAccessToken("user-1", "ilya_sushkov")
	if err != nil {
		t.Fatal(err)
	}
	claims, err := mgr.ParseAccessToken(tok)
	if err != nil {
		t.Fatal(err)
	}
	if claims.UserID != "user-1" || claims.Username != "ilya_sushkov" {
		t.Fatalf("unexpected claims: %+v", claims)
	}
	otherMgr, _ := NewManager("different-secret-16-chars-long")
	if _, err := otherMgr.ParseAccessToken(tok); err == nil {
		t.Fatal("expected signature verification failure")
	}
}

func TestRegistrationValidators(t *testing.T) {
	phone, err := NormalizePhone("8 (900) 111-22-33")
	if err != nil || phone != "+79001112233" {
		t.Fatalf("unexpected phone normalization: %s, %v", phone, err)
	}
	if _, err := NormalizePhone("123"); err == nil {
		t.Fatal("expected short phone to fail")
	}
	email, err := NormalizeEmail(" Sushkov@Example.COM ")
	if err != nil || email != "sushkov@example.com" {
		t.Fatalf("unexpected email normalization: %s, %v", email, err)
	}
	if _, err := NormalizeEmail("invalid-email"); err == nil {
		t.Fatal("expected invalid email to fail")
	}
	username, err := NormalizeUsername("Ilya_Sushkov")
	if err != nil || username != "ilya_sushkov" {
		t.Fatalf("unexpected username normalization: %s, %v", username, err)
	}
	if _, err := NormalizeUsername("a!"); err == nil {
		t.Fatal("expected invalid username to fail")
	}
	if _, err := ValidateBirthDate("2004-05-14"); err != nil {
		t.Fatalf("expected valid birth date, got %v", err)
	}
	if _, err := ValidateBirthDate("2099-01-01"); err == nil {
		t.Fatal("expected future birth date to fail")
	}
}
