package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net/mail"
	"regexp"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"
)

var (
	usernamePattern = regexp.MustCompile(`^[a-z0-9_]{3,32}$`)
	phoneCleanRegex = regexp.MustCompile(`[^\d+]`)
)

type Claims struct {
	UserID   string `json:"uid"`
	Username string `json:"username"`
	jwt.RegisteredClaims
}

type Manager struct {
	secret     []byte
	accessTTL  time.Duration
	refreshTTL time.Duration
}

func NewManager(secret string) (*Manager, error) {
	if len(secret) < 16 {
		return nil, errors.New("JWT_SECRET must be at least 16 characters")
	}
	return &Manager{
		secret:     []byte(secret),
		accessTTL:  30 * time.Minute,
		refreshTTL: 7 * 24 * time.Hour,
	}, nil
}

func (m *Manager) RefreshTTL() time.Duration {
	return m.refreshTTL
}

func NewUUID() (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%08x-%04x-%04x-%04x-%012x",
		b[0:4], b[4:6], b[6:8], b[8:10], b[10:16]), nil
}

// HashPassword returns a bcrypt hash without retaining the plaintext password.
func HashPassword(password string) (string, error) {
	if len(password) < 6 || len(password) > 128 {
		return "", errors.New("пароль должен содержать от 6 до 128 символов")
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return "", err
	}
	return string(hash), nil
}

// VerifyPassword compares a password with its stored bcrypt hash.
func VerifyPassword(hash, password string) bool {
	if hash == "" || password == "" {
		return false
	}
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) == nil
}

// IssueAccessToken signs a short-lived JWT containing the user identity.
func (m *Manager) IssueAccessToken(userID, username string) (string, time.Time, error) {
	now := time.Now().UTC()
	expires := now.Add(m.accessTTL)
	claims := Claims{
		UserID:   userID,
		Username: username,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   userID,
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(expires),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	signed, err := token.SignedString(m.secret)
	return signed, expires, err
}

// ParseAccessToken validates the JWT signature, expiry, and user claim.
func (m *Manager) ParseAccessToken(tokenString string) (*Claims, error) {
	parsed, err := jwt.ParseWithClaims(tokenString, &Claims{}, func(token *jwt.Token) (any, error) {
		if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, errors.New("unexpected signing method")
		}
		return m.secret, nil
	})
	if err != nil {
		return nil, err
	}
	claims, ok := parsed.Claims.(*Claims)
	if !ok || !parsed.Valid || claims.UserID == "" {
		return nil, errors.New("invalid token claims")
	}
	return claims, nil
}

// GenerateRefreshToken returns a random token and the hash stored in PostgreSQL.
func GenerateRefreshToken() (raw string, hash string, err error) {
	var b [32]byte
	if _, err = rand.Read(b[:]); err != nil {
		return "", "", err
	}
	raw = hex.EncodeToString(b[:])
	return raw, HashToken(raw), nil
}

func HashToken(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

// NormalizePhone validates phone digits and produces a common login format.
func NormalizePhone(input string) (string, error) {
	trimmed := strings.TrimSpace(input)
	cleaned := phoneCleanRegex.ReplaceAllString(trimmed, "")
	digits := strings.TrimPrefix(cleaned, "+")
	if len(digits) < 10 || len(digits) > 15 {
		return "", errors.New("укажите корректный номер телефона (10–15 цифр)")
	}
	for _, r := range digits {
		if r < '0' || r > '9' {
			return "", errors.New("номер телефона содержит недопустимые символы")
		}
	}
	if len(digits) == 11 && strings.HasPrefix(digits, "8") && !strings.HasPrefix(cleaned, "+") {
		digits = "7" + digits[1:]
	}
	return "+" + digits, nil
}

// NormalizeEmail validates and lowercases an email address.
func NormalizeEmail(input string) (string, error) {
	trimmed := strings.ToLower(strings.TrimSpace(input))
	if trimmed == "" || len(trimmed) > 254 {
		return "", errors.New("укажите корректный адрес электронной почты")
	}
	addr, err := mail.ParseAddress(trimmed)
	if err != nil || addr.Address != trimmed || !strings.Contains(trimmed, ".") {
		return "", errors.New("проверьте формат электронной почты")
	}
	return trimmed, nil
}

// NormalizeUsername enforces the allowed username alphabet and length.
func NormalizeUsername(input string) (string, error) {
	trimmed := strings.ToLower(strings.TrimSpace(input))
	if !usernamePattern.MatchString(trimmed) {
		return "", errors.New("никнейм: 3–32 символа (латинские буквы, цифры, _)")
	}
	return trimmed, nil
}

// ValidateBirthDate rejects invalid dates and ages outside the supported range.
func ValidateBirthDate(input string) (time.Time, error) {
	trimmed := strings.TrimSpace(input)
	if trimmed == "" {
		return time.Time{}, errors.New("укажите дату рождения")
	}
	parsed, err := time.Parse("2006-01-02", trimmed)
	if err != nil {
		return time.Time{}, errors.New("дата рождения должна быть в формате ГГГГ-ММ-ДД")
	}
	now := time.Now().UTC()
	if parsed.After(now) {
		return time.Time{}, errors.New("дата рождения не может быть в будущем")
	}
	ageYears := now.Year() - parsed.Year()
	if now.YearDay() < parsed.YearDay() {
		ageYears--
	}
	if ageYears < 13 || ageYears > 120 {
		return time.Time{}, errors.New("возраст пользователя должен быть от 13 до 120 лет")
	}
	return parsed, nil
}
