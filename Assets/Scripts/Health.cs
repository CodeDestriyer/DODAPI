using UnityEngine;

// Здоровье объекта. Оружие вызывает TakeDamage через SendMessage.
// Когда здоровье кончается — объект умирает (удаляется).
public class Health : MonoBehaviour
{
    public float maxHealth = 100f;
    private float current;

    void Awake()
    {
        current = maxHealth;
    }

    // Вызывается оружием при попадании.
    public void TakeDamage(float amount)
    {
        current -= amount;
        Debug.Log(name + " получил урон " + amount + ", осталось " + current);

        if (current <= 0f)
            Die();
    }

    void Die()
    {
        Debug.Log(name + " убит!");
        Destroy(gameObject);
    }
}
